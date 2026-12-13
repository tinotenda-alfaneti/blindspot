import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { gradeAttempt, sanLine, scheduleNext } from '@chesslab/chess-domain';
import {
  AttemptRequest,
  type AttemptResponse,
  type HistoryResponse,
  type NextExerciseResponse,
} from '@chesslab/api-contracts';
import { LOCAL_USER_ID, type DB } from '@chesslab/db';
import { HttpError, notFound, validate } from '../../http.js';
import { dueStats, exerciseForAttempt, gameMoveSan, history, nextDue } from './repository.js';

const HistoryQuery = z.object({ limit: z.coerce.number().int().min(1).max(500).default(50) });

export async function trainingRoutes(app: FastifyInstance, { db }: { db: DB }) {
  app.get('/training/next', async (): Promise<NextExerciseResponse> => {
    const now = new Date();
    const [ex, stats] = await Promise.all([
      nextDue(db, LOCAL_USER_ID, now),
      dueStats(db, LOCAL_USER_ID, now),
    ]);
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
            opponent: ex.playerColor === 'black' ? ex.white : ex.black,
            playedAt: ex.playedAt?.toISOString() ?? null,
            seenBefore: Number(ex.attempts ?? 0) > 0,
          }
        : null,
      dueCount: stats.dueCount,
      nextDueAt: stats.nextDueAt?.toISOString() ?? null,
    };
  });

  app.post('/training/attempts', async (req): Promise<AttemptResponse> => {
    const body = validate(AttemptRequest, req.body);
    const ex = await exerciseForAttempt(db, LOCAL_USER_ID, body.exerciseId);
    if (!ex) throw notFound('Exercise');
    const result = gradeAttempt(ex, body.moveUci);
    if (!result)
      throw new HttpError(400, 'ILLEGAL_MOVE', 'That move is not legal in this position');

    const next = scheduleNext(ex, result.grade, body.timeMs);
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
      nextDueAt: next.dueAt.toISOString(),
      intervalDays: next.intervalDays,
    };
  });

  app.get('/training/history', async (req): Promise<HistoryResponse> => {
    const { limit } = validate(HistoryQuery, req.query);
    const rows = await history(db, LOCAL_USER_ID, limit);
    return { attempts: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })) };
  });
}
