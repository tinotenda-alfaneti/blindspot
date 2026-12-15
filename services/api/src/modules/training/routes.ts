import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  checkPuzzle,
  gradeAttempt,
  playerMoveCount,
  puzzleHint,
  puzzleLine,
  sanLine,
  scheduleNext,
  motifLabel,
  DEFAULT_TIME_CLASSES,
  gameName,
  lichessPractice,
  lichessThemeUrl,
  themeLabel,
} from '@chesslab/chess-domain';
import {
  AttemptRequest,
  type AttemptResponse,
  PuzzleCheckRequest,
  type PuzzleCheckResponse,
  type PuzzleHintResponse,
  type HistoryResponse,
  type NextExerciseResponse,
  type LichessPracticeResponse,
} from '@chesslab/api-contracts';
import { LOCAL_USER_ID, type DB } from '@chesslab/db';
import { HttpError, notFound, validate } from '../../http.js';
import {
  dueStats,
  exerciseWithAttempts,
  exerciseForAttempt,
  gameMoveSan,
  history,
} from './repository.js';
import { loadSession, recentGameIds } from './queue.js';
import { getSettings } from '../settings/repository.js';

const IdParams = z.object({ id: z.guid() });
const HintQuery = z.object({ done: z.coerce.number().int().min(0).max(20).default(0) });

const HistoryQuery = z.object({ limit: z.coerce.number().int().min(1).max(500).default(50) });

export async function trainingRoutes(app: FastifyInstance, { db }: { db: DB }) {
  app.get('/training/next', async (): Promise<NextExerciseResponse> => {
    const now = new Date();
    const [session, stats] = await Promise.all([
      loadSession(db, LOCAL_USER_ID, now),
      dueStats(db, LOCAL_USER_ID, now),
    ]);
    const first = session.order[0];
    const ex = first ? await exerciseWithAttempts(db, LOCAL_USER_ID, first.id) : undefined;
    return {
      exercise: ex
        ? {
            id: ex.id,
            fen: ex.fen,
            sideToMove: ex.sideToMove,
            prompt: ex.prompt,
            category: ex.category,
            difficulty: ex.difficulty,
            gameId: ex.gameId,
            ply: ex.ply,
            gameName: gameName(ex.white, ex.black, ex.playedAt, ex.playerColor),
            playedAt: ex.playedAt?.toISOString() ?? null,
            seenBefore: Number(ex.attempts ?? 0) > 0,
            movesToFind: playerMoveCount(puzzleLine(ex.fen, ex.solutionLine)),
          }
        : null,
      dueCount: session.order.length,
      // When today's session is done, the next thing due is tomorrow's new exercises
      // (if any are waiting) or the next scheduled review.
      nextDueAt: stats.nextDueAt?.toISOString() ?? null,
      session: {
        reviews: session.reviews,
        newLeft: session.newLeft,
        backlog: session.backlog,
        newPerDay: session.newPerDay,
        focus: session.focus.slice(0, 3),
      },
    };
  });

  const puzzleFor = async (id: string) => {
    const ex = await exerciseForAttempt(db, LOCAL_USER_ID, id);
    if (!ex) throw notFound('Exercise');
    return { fen: ex.fen, solution: ex.solutionLine, acceptableUci: ex.acceptableUci };
  };

  // Checks a step of the sequence. Nothing is recorded; the attempt is stored at the end.
  app.post('/training/exercises/:id/check', async (req): Promise<PuzzleCheckResponse> => {
    const { id } = validate(IdParams, req.params);
    const { moves } = validate(PuzzleCheckRequest, req.body);
    const step = checkPuzzle(await puzzleFor(id), moves);
    if (step.status === 'illegal')
      throw new HttpError(400, 'ILLEGAL_MOVE', 'That move is not legal in this position');
    return step;
  });

  app.get('/training/exercises/:id/hint', async (req): Promise<PuzzleHintResponse> => {
    const { id } = validate(IdParams, req.params);
    const { done } = validate(HintQuery, req.query);
    return { square: puzzleHint(await puzzleFor(id), done) };
  });

  app.post('/training/attempts', async (req): Promise<AttemptResponse> => {
    const body = validate(AttemptRequest, req.body);
    const ex = await exerciseForAttempt(db, LOCAL_USER_ID, body.exerciseId);
    if (!ex) throw notFound('Exercise');
    if (body.moveUci === null && !body.revealed)
      throw new HttpError(400, 'NO_MOVE', 'Play a move or ask for the solution');
    const graded =
      body.moveUci === null
        ? { grade: 'incorrect' as const, moveUci: '', moveSan: '—' }
        : gradeAttempt(ex, body.moveUci);
    if (!graded)
      throw new HttpError(400, 'ILLEGAL_MOVE', 'That move is not legal in this position');
    // Needing a retry, a hint or the solution means it isn't known yet: review it soon.
    const helped = body.retries > 0 || body.hints > 0 || body.revealed;
    const result = helped ? { ...graded, grade: 'incorrect' as const } : graded;

    const next = scheduleNext(ex, result.grade);
    await db.transaction().execute(async (trx) => {
      const prior = await trx
        .selectFrom('exerciseAttempts')
        .select((eb) => eb.fn.countAll<string>().as('n'))
        .where('exerciseId', '=', ex.id)
        .executeTakeFirstOrThrow();
      await trx
        .insertInto('exerciseAttempts')
        .values({
          userId: LOCAL_USER_ID,
          exerciseId: ex.id,
          moveUci: result.moveUci,
          moveSan: result.moveSan,
          grade: result.grade,
          timeMs: body.timeMs,
          attemptNumber: Number(prior.n) + 1,
        })
        .execute();
      await trx
        .updateTable('trainingCards')
        .set({
          dueAt: next.dueAt,
          intervalDays: next.intervalDays,
          reps: next.reps,
          lapses: next.lapses,
          lastReviewedAt: new Date(),
        })
        .where('exerciseId', '=', ex.id)
        .execute();
    });

    return {
      grade: result.grade,
      playedSan: result.moveSan,
      bestSan: ex.bestSan,
      acceptableSan: ex.acceptableUci
        .filter((u) => u !== ex.bestUci)
        .map((u) => sanLine(ex.fen, [u], 1)[0] ?? u),
      solutionLine: ex.solutionLine,
      explanation: ex.explanation,
      gameMoveSan: await gameMoveSan(db, ex.gameId, ex.ply),
      tactic: motifLabel(ex.motif),
      nextDueAt: next.dueAt.toISOString(),
      intervalDays: next.intervalDays,
    };
  });

  // Themes to practise on Lichess, from the serious mistakes in the last 20 games. Only links:
  // the player opens them; ChessLab never calls Lichess.
  app.get('/training/lichess', async (): Promise<LichessPracticeResponse> => {
    const settings = await getSettings(db, LOCAL_USER_ID);
    const ids = await recentGameIds(
      db,
      LOCAL_USER_ID,
      settings.timeClasses ?? DEFAULT_TIME_CLASSES,
    );
    const mistakes = ids.length
      ? await db
          .selectFrom('mistakes')
          .select(['category', 'evidence'])
          .where('userId', '=', LOCAL_USER_ID)
          .where('gameId', 'in', ids)
          .where('severity', '!=', 'inaccuracy')
          .execute()
      : [];
    return {
      games: ids.length,
      groups: lichessPractice(
        mistakes.map((m) => ({
          category: m.category,
          evidence: m.evidence as Record<string, unknown> | null,
        })),
      ).map((g) => ({
        ...g,
        themes: g.themes.map((t) => ({ theme: t, label: themeLabel(t), url: lichessThemeUrl(t) })),
      })),
    };
  });

  app.get('/training/history', async (req): Promise<HistoryResponse> => {
    const { limit } = validate(HistoryQuery, req.query);
    const rows = await history(db, LOCAL_USER_ID, limit);
    return { attempts: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })) };
  });
}
