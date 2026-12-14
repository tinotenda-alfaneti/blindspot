import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  compareWithRepertoire,
  drillPositions,
  fenOf,
  gradeAttempt,
  lineTo,
  MAX_REPERTOIRE_PLIES,
  parseRepertoirePgn,
  parseUciMove,
  positionFromFen,
  positionKey,
  reachable,
  REPERTOIRE_START_FEN,
  sanLine,
  scheduleNext,
  toUci,
  type RepertoireMove,
  type Side,
  gameName,
} from '@chesslab/chess-domain';
import {
  AddRepertoireMoveRequest,
  Color,
  DrillAttemptRequest,
  RepertoireImportRequest,
  UpdateRepertoireMoveRequest,
  type DrillAttemptResponse,
  type DrillNextResponse,
  type RepertoireGamesResponse,
  type RepertoireImportResponse,
  type RepertoireMoveDto,
  type RepertoireResponse,
} from '@chesslab/api-contracts';
import { LOCAL_USER_ID, type DB } from '@chesslab/db';
import { HttpError, notFound, validate } from '../../http.js';
import { points } from '../analytics/compute.js';
import {
  cardStats,
  deleteMoves,
  gamesWithOpenings,
  getCard,
  insertMoves,
  listMoves,
  nextCard,
  pruneCards,
  type StoredRepertoireMove,
} from './repository.js';

export const START_KEY = positionKey(positionFromFen(REPERTOIRE_START_FEN));
/** Opening performance is grouped by this many plies of the book line. */
const LINE_PLIES = 6;

const ColorQuery = z.object({ color: Color });
const OptionalColorQuery = z.object({ color: Color.optional() });
const IdParams = z.object({ id: z.guid() });

/** After any deletion: drop moves no longer reachable from the start, and their drill cards. */
async function prune(db: DB, color: Side) {
  const moves = await listMoves(db, LOCAL_USER_ID, color);
  const keep = new Set(reachable(moves, START_KEY).map((m) => m.id));
  await deleteMoves(
    db,
    LOCAL_USER_ID,
    moves.filter((m) => !keep.has(m.id)).map((m) => m.id),
  );
  const remaining = moves.filter((m) => keep.has(m.id));
  await pruneCards(db, LOCAL_USER_ID, color, drillPositions(remaining, color));
}

export async function repertoireRoutes(app: FastifyInstance, { db }: { db: DB }) {
  app.get('/repertoire', async (req): Promise<RepertoireResponse> => {
    const { color } = validate(ColorQuery, req.query);
    return { moves: await listMoves(db, LOCAL_USER_ID, color) };
  });

  app.post('/repertoire/moves', async (req, reply): Promise<RepertoireMoveDto> => {
    const body = validate(AddRepertoireMoveRequest, req.body);
    let pos;
    try {
      pos = positionFromFen(body.fenBefore);
    } catch {
      throw new HttpError(400, 'INVALID_FEN', 'Invalid position');
    }
    const move = parseUciMove(pos, body.uci);
    if (!move) throw new HttpError(400, 'ILLEGAL_MOVE', 'That move is not legal in this position');
    const parentKey = positionKey(pos);
    const existing = await listMoves(db, LOCAL_USER_ID, body.color);
    if (parentKey !== START_KEY && !existing.some((m) => m.positionKey === parentKey)) {
      throw new HttpError(400, 'NOT_IN_REPERTOIRE', 'Add the moves leading to this position first');
    }
    const after = pos.clone();
    const uci = toUci(pos, move);
    const san = sanLine(fenOf(pos), [uci], 1)[0] ?? uci;
    after.play(move);
    const m: RepertoireMove = {
      parentKey,
      fenBefore: fenOf(pos),
      uci,
      san,
      positionKey: positionKey(after),
      fenAfter: fenOf(after),
      mover: pos.turn,
      comment: body.comment ?? '',
    };
    const added = await insertMoves(db, LOCAL_USER_ID, body.color, [m]);
    reply.code(added ? 201 : 200);
    const stored = (await listMoves(db, LOCAL_USER_ID, body.color)).find(
      (x) => x.parentKey === parentKey && x.uci === uci,
    )!;
    return stored;
  });

  app.patch('/repertoire/moves/:id', async (req): Promise<RepertoireMoveDto> => {
    const { id } = validate(IdParams, req.params);
    const { comment } = validate(UpdateRepertoireMoveRequest, req.body);
    const row = await db
      .updateTable('repertoireMoves')
      .set({ comment })
      .where('userId', '=', LOCAL_USER_ID)
      .where('id', '=', id)
      .returning(['color'])
      .executeTakeFirst();
    if (!row) throw notFound('Move');
    return (await listMoves(db, LOCAL_USER_ID, row.color)).find((m) => m.id === id)!;
  });

  /** Deletes the move and everything that was only reachable through it. */
  app.delete('/repertoire/moves/:id', async (req, reply) => {
    const { id } = validate(IdParams, req.params);
    const row = await db
      .deleteFrom('repertoireMoves')
      .where('userId', '=', LOCAL_USER_ID)
      .where('id', '=', id)
      .returning(['color'])
      .executeTakeFirst();
    if (!row) throw notFound('Move');
    await prune(db, row.color);
    reply.code(204);
  });

  app.post('/repertoire/import', async (req): Promise<RepertoireImportResponse> => {
    const body = validate(RepertoireImportRequest, req.body);
    const parsed = parseRepertoirePgn(body.pgn);
    const existing = await listMoves(db, LOCAL_USER_ID, body.color);
    // Only moves reachable from the standard start position (with the existing repertoire).
    const combined = [...existing, ...parsed.moves.map((m) => ({ ...m, id: '' }))];
    const keep = new Set(reachable(combined, START_KEY).filter((m) => m.id === ''));
    const moves = parsed.moves.filter((_, i) => keep.has(combined[existing.length + i]!));
    const added = await insertMoves(db, LOCAL_USER_ID, body.color, moves);
    const errors = [...parsed.errors];
    const dropped = parsed.moves.length - moves.length;
    if (dropped) errors.push(`${dropped} moves skipped: not reachable from the standard start`);
    return { added, existing: moves.length - added, errors };
  });

  app.get('/repertoire/drill/next', async (req): Promise<DrillNextResponse> => {
    const { color } = validate(OptionalColorQuery, req.query);
    const now = new Date();
    const [card, stats] = await Promise.all([
      nextCard(db, LOCAL_USER_ID, color, now),
      cardStats(db, LOCAL_USER_ID, color, now),
    ]);
    let position: DrillNextResponse['position'] = null;
    if (card) {
      const moves = await listMoves(db, LOCAL_USER_ID, card.color);
      position = {
        color: card.color,
        positionKey: card.positionKey,
        fen: card.fen,
        line: lineTo(moves, card.positionKey, START_KEY) ?? [],
        reps: card.reps,
      };
    }
    return {
      position,
      dueCount: stats.dueCount,
      nextDueAt: stats.nextDueAt?.toISOString() ?? null,
    };
  });

  app.post('/repertoire/drill', async (req): Promise<DrillAttemptResponse> => {
    const body = validate(DrillAttemptRequest, req.body);
    const card = await getCard(db, LOCAL_USER_ID, body.color, body.positionKey);
    if (!card) throw notFound('Drill position');
    const prepared = (await listMoves(db, LOCAL_USER_ID, body.color)).filter(
      (m) => m.parentKey === card.positionKey && m.mover === body.color,
    );
    if (prepared.length === 0) throw notFound('Drill position');
    const graded = gradeAttempt(
      { fen: card.fen, bestUci: prepared[0]!.uci, acceptableUci: prepared.map((m) => m.uci) },
      body.uci,
    );
    if (!graded)
      throw new HttpError(400, 'ILLEGAL_MOVE', 'That move is not legal in this position');
    const correct = graded.grade !== 'incorrect';
    const next = scheduleNext(card, correct ? 'best' : 'incorrect', body.timeMs);
    await db
      .updateTable('repertoireCards')
      .set({
        dueAt: next.dueAt,
        intervalDays: next.intervalDays,
        reps: next.reps,
        lapses: next.lapses,
        lastReviewedAt: new Date(),
      })
      .where('userId', '=', LOCAL_USER_ID)
      .where('color', '=', body.color)
      .where('positionKey', '=', card.positionKey)
      .execute();
    return {
      correct,
      playedSan: graded.moveSan,
      expected: prepared.map((m) => ({ san: m.san, comment: m.comment })),
      nextDueAt: next.dueAt.toISOString(),
      intervalDays: next.intervalDays,
    };
  });

  app.get('/repertoire/games', async (req): Promise<RepertoireGamesResponse> => {
    const { color } = validate(ColorQuery, req.query);
    const [moves, games] = await Promise.all([
      listMoves(db, LOCAL_USER_ID, color),
      gamesWithOpenings(db, LOCAL_USER_ID, color, MAX_REPERTOIRE_PLIES),
    ]);
    return repertoireReport(color, moves, games);
  });
}

type ReportGame = Awaited<ReturnType<typeof gamesWithOpenings>>[number];

export function repertoireReport(
  color: Side,
  moves: StoredRepertoireMove[],
  games: ReportGame[],
): RepertoireGamesResponse {
  const rows = games.map((g) => {
    const r = compareWithRepertoire(g.positions, moves, color);
    return {
      gameId: g.id,
      gameName: gameName(g.white, g.black, g.playedAt ?? g.importedAt, color),
      playedAt: (g.playedAt ?? g.importedAt).toISOString(),
      result: g.result,
      score: points({ result: g.result, playerColor: color }),
      inBook: r.inBook,
      bookLine: r.bookLine,
      deviation: r.deviation && {
        kind: r.deviation.kind,
        ply: r.deviation.ply,
        fen: r.deviation.fen,
        played: r.deviation.played,
        expected: r.deviation.expected,
        positionKey: r.deviation.positionKey,
      },
    };
  });

  const unfamiliar = new Map<string, { fen: string; count: number; replies: Set<string> }>();
  for (const r of rows) {
    const d = r.deviation;
    if (d?.kind !== 'opponent_deviated') continue;
    const u = unfamiliar.get(d.positionKey) ?? { fen: d.fen, count: 0, replies: new Set() };
    u.count++;
    if (d.played) u.replies.add(d.played);
    unfamiliar.set(d.positionKey, u);
  }

  const lines = new Map<string, { line: string[]; scores: number[]; games: number; you: number }>();
  for (const r of rows) {
    if (r.inBook === 0) continue;
    const line = r.bookLine.slice(0, LINE_PLIES);
    const key = line.join(' ');
    const l = lines.get(key) ?? { line, scores: [], games: 0, you: 0 };
    l.games++;
    if (r.score !== null) l.scores.push(r.score);
    if (r.deviation?.kind === 'you_deviated') l.you++;
    lines.set(key, l);
  }

  return {
    color,
    games: rows.slice(0, 50).map(({ deviation, ...r }) => ({
      ...r,
      deviation: deviation && {
        kind: deviation.kind,
        ply: deviation.ply,
        fen: deviation.fen,
        played: deviation.played,
        expected: deviation.expected,
      },
    })),
    unfamiliar: [...unfamiliar]
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 10)
      .map(([key, u]) => ({
        fen: u.fen,
        line: lineTo(moves, key, START_KEY) ?? [],
        count: u.count,
        replies: [...u.replies],
      })),
    lines: [...lines.values()]
      .sort((a, b) => b.games - a.games)
      .map((l) => ({
        line: l.line,
        games: l.games,
        score: l.scores.length
          ? Math.round((l.scores.reduce((s, x) => s + x, 0) / l.scores.length) * 100) / 100
          : null,
        youDeviated: l.you,
      })),
  };
}
