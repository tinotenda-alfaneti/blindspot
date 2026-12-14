import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import { z } from 'zod';
import {
  checkLinePuzzle,
  linePuzzleHint,
  puzzleRatingUpdate,
  puzzleReviewInterval,
  puzzleStart,
  themeLabel,
  uciLineToSan,
} from '@chesslab/chess-domain';
import {
  CreateWoodpeckerRequest,
  PuzzleAttemptRequest,
  PuzzleCheckRequest,
  PuzzleMode,
  type PuzzleAttemptResponse,
  type PuzzleCheckResponse,
  type PuzzleDto,
  type PuzzleHintResponse,
  type PuzzleNextResponse,
  type PuzzleStatusResponse,
} from '@chesslab/api-contracts';
import { LOCAL_USER_ID, type DB } from '@chesslab/db';
import { HttpError, notFound, validate } from '../../http.js';
import {
  findPuzzle,
  nextReview,
  puzzleCount,
  puzzleRating,
  randomPuzzle,
  recentRate,
  reviewsDue,
  themeStats,
  userFocusThemes,
  woodpeckerSets,
  type PuzzleRow,
} from './repository.js';

const NO_PUZZLES =
  'No puzzles yet. Download the Lichess puzzle database and import it (see Puzzles → Set up).';

const NextQuery = z.object({ mode: PuzzleMode.default('focus'), setId: z.guid().optional() });

function toDto(
  p: PuzzleRow,
  mode: PuzzleDto['mode'],
  extra: Partial<Pick<PuzzleDto, 'setId' | 'cycle' | 'index' | 'setSize'>> = {},
): PuzzleDto {
  const s = puzzleStart(p.fen, p.moves);
  return {
    id: p.id,
    fen: p.fen,
    lastMove: s.lastMove,
    side: s.side,
    playerMoves: Math.ceil(s.solution.length / 2),
    mode,
    setId: extra.setId ?? null,
    cycle: extra.cycle ?? null,
    index: extra.index ?? null,
    setSize: extra.setSize ?? null,
  };
}

export async function puzzlesRoutes(app: FastifyInstance, { db }: { db: DB }) {
  const userId = LOCAL_USER_ID;

  app.get('/puzzles', async (): Promise<PuzzleStatusResponse> => {
    const now = new Date();
    const [installed, r, due, focus, stats, sets, rate] = await Promise.all([
      puzzleCount(db),
      puzzleRating(db, userId),
      reviewsDue(db, userId, now),
      userFocusThemes(db, userId),
      themeStats(db, userId),
      woodpeckerSets(db, userId),
      recentRate(db, userId),
    ]);
    const attempts = stats.length
      ? Number(
          (
            await db
              .selectFrom('puzzleAttempts')
              .select((eb) => eb.fn.countAll<string>().as('n'))
              .where('userId', '=', userId)
              .executeTakeFirstOrThrow()
          ).n,
        )
      : 0;
    return {
      installed,
      rating: r.rating,
      attempts,
      recentRate: rate,
      reviewsDue: due,
      focusThemes: focus.map((t) => ({ theme: t, label: themeLabel(t) })),
      themeStats: stats.slice(0, 16).map((s) => ({ ...s, label: themeLabel(s.theme) })),
      sets: sets.map(({ puzzleIds: _ids, ...s }) => s),
    };
  });

  app.get('/puzzles/next', async (req): Promise<PuzzleNextResponse> => {
    const q = validate(NextQuery, req.query);
    if ((await puzzleCount(db)) === 0) return { puzzle: null, reason: NO_PUZZLES };

    if (q.mode === 'review') {
      const p = await nextReview(db, userId, new Date());
      return p
        ? { puzzle: toDto(p, 'review'), reason: null }
        : { puzzle: null, reason: 'No missed puzzles are due for review.' };
    }

    if (q.mode === 'woodpecker') {
      if (!q.setId) throw new HttpError(400, 'VALIDATION', 'setId is required');
      const set = (await woodpeckerSets(db, userId)).find((s) => s.id === q.setId);
      if (!set) throw notFound('Set');
      const last = set.cycles.at(-1);
      const cycle = !last ? 1 : last.finishedAt ? last.cycle + 1 : last.cycle;
      const doneIds = new Set(
        (
          await db
            .selectFrom('puzzleAttempts')
            .select('puzzleId')
            .where('userId', '=', userId)
            .where('setId', '=', set.id)
            .where('cycle', '=', cycle)
            .execute()
        ).map((r) => r.puzzleId),
      );
      const index = set.puzzleIds.findIndex((id) => !doneIds.has(id));
      const p = index >= 0 ? await findPuzzle(db, set.puzzleIds[index]!) : undefined;
      if (!p) return { puzzle: null, reason: 'This set has no puzzles left to play.' };
      return {
        puzzle: toDto(p, 'woodpecker', {
          setId: set.id,
          cycle,
          index: index + 1,
          setSize: set.size,
        }),
        reason: null,
      };
    }

    const { rating } = await puzzleRating(db, userId);
    const themes = q.mode === 'focus' ? await userFocusThemes(db, userId) : null;
    // Slightly above the current rating, so puzzles stretch the player; widen if none fit.
    const p =
      (await randomPuzzle(db, userId, rating - 100, rating + 150, themes)) ??
      (await randomPuzzle(db, userId, rating - 400, rating + 400, themes)) ??
      (await randomPuzzle(db, userId, 0, 4000, null));
    return p
      ? { puzzle: toDto(p, themes?.length ? q.mode : 'mixed'), reason: null }
      : { puzzle: null, reason: 'No new puzzles found.' };
  });

  app.post('/puzzles/:id/check', async (req): Promise<PuzzleCheckResponse> => {
    const { id } = req.params as { id: string };
    const body = validate(PuzzleCheckRequest, req.body);
    const p = await findPuzzle(db, id);
    if (!p) throw notFound('Puzzle');
    const s = puzzleStart(p.fen, p.moves);
    const step = checkLinePuzzle(s.fen, s.solution, body.moves);
    if (step.status === 'illegal') throw new HttpError(400, 'ILLEGAL_MOVE', 'Illegal move');
    return step;
  });

  app.get('/puzzles/:id/hint', async (req): Promise<PuzzleHintResponse> => {
    const { id } = req.params as { id: string };
    const { done } = validate(z.object({ done: z.coerce.number().int().min(0) }), req.query);
    const p = await findPuzzle(db, id);
    if (!p) throw notFound('Puzzle');
    return { square: linePuzzleHint(puzzleStart(p.fen, p.moves).solution, done) };
  });

  app.post('/puzzles/attempts', async (req): Promise<PuzzleAttemptResponse> => {
    const body = validate(PuzzleAttemptRequest, req.body);
    const p = await findPuzzle(db, body.puzzleId);
    if (!p) throw notFound('Puzzle');
    const { rating, rated } = await puzzleRating(db, userId);
    // Only fresh puzzles move the rating; reviews and Woodpecker repeats are practice.
    const counts = body.mode === 'focus' || body.mode === 'mixed';
    const after = counts ? puzzleRatingUpdate(rating, p.rating, body.solved, rated) : rating;

    let cycle: number | null = null;
    if (body.mode === 'woodpecker') {
      if (!body.setId) throw new HttpError(400, 'VALIDATION', 'setId is required');
      const set = (await woodpeckerSets(db, userId)).find((s) => s.id === body.setId);
      if (!set || !set.puzzleIds.includes(p.id)) throw notFound('Set');
      const last = set.cycles.at(-1);
      cycle = !last ? 1 : last.finishedAt ? last.cycle + 1 : last.cycle;
    }
    await db
      .insertInto('puzzleAttempts')
      .values({
        userId,
        puzzleId: p.id,
        mode: body.mode,
        setId: body.mode === 'woodpecker' ? body.setId : null,
        cycle,
        solved: body.solved,
        timeMs: body.timeMs,
        ratingBefore: rating,
        ratingAfter: after,
      })
      .execute();

    let nextReviewDays: number | null = null;
    if (body.mode !== 'woodpecker') {
      const prev = await db
        .selectFrom('puzzleReviews')
        .select(['intervalDays', 'lapses'])
        .where('userId', '=', userId)
        .where('puzzleId', '=', p.id)
        .executeTakeFirst();
      nextReviewDays = puzzleReviewInterval(prev?.intervalDays ?? null, body.solved);
      if (nextReviewDays === null) {
        await db
          .deleteFrom('puzzleReviews')
          .where('userId', '=', userId)
          .where('puzzleId', '=', p.id)
          .execute();
      } else {
        const dueAt = new Date(Date.now() + nextReviewDays * 86_400_000);
        const lapses = (prev?.lapses ?? 0) + (body.solved ? 0 : 1);
        await db
          .insertInto('puzzleReviews')
          .values({ userId, puzzleId: p.id, dueAt, intervalDays: nextReviewDays, lapses })
          .onConflict((oc) =>
            oc
              .columns(['userId', 'puzzleId'])
              .doUpdateSet({ dueAt, intervalDays: nextReviewDays!, lapses }),
          )
          .execute();
      }
    }

    const s = puzzleStart(p.fen, p.moves);
    return {
      solutionSan: uciLineToSan(s.fen, s.solution),
      startFen: s.fen,
      themes: p.themes.map((t) => ({ theme: t, label: themeLabel(t) })),
      puzzleRating: p.rating,
      ratingBefore: rating,
      ratingAfter: after,
      gameUrl: p.gameUrl,
      nextReviewDays,
    };
  });

  // A Woodpecker set: easier puzzles (below the current rating) solved again and again,
  // faster each cycle. Mostly the player's focus themes, with a share of everything else.
  app.post('/puzzles/woodpecker', async (req) => {
    const body = validate(CreateWoodpeckerRequest, req.body);
    if ((await puzzleCount(db)) === 0) throw new HttpError(409, 'NO_PUZZLES', NO_PUZZLES);
    const { rating } = await puzzleRating(db, userId);
    const themes = await userFocusThemes(db, userId);
    const lo = rating - 400;
    const hi = rating - 100;
    const pick = async (n: number, t: string[] | null, taken: Set<string>) => {
      const pivot = Math.random();
      const ids: string[] = [];
      // From a random point on the random key, wrapping around once.
      for (const [op, order] of [
        ['>=', 'asc'],
        ['<', 'desc'],
      ] as const) {
        let q = db
          .selectFrom('puzzles')
          .select('id')
          .where('rating', '>=', lo)
          .where('rating', '<=', hi)
          .where('popularity', '>=', 80)
          .where('rand', op, pivot);
        if (t?.length) q = q.where(sql<boolean>`themes && ${sql.val(t)}::text[]`);
        const rows = await q
          .orderBy('rand', order)
          .limit(n + taken.size)
          .execute();
        for (const r of rows) if (!taken.has(r.id) && ids.length < n) ids.push(r.id);
        if (ids.length >= n) break;
      }
      return ids;
    };
    const focusIds = themes.length
      ? await pick(Math.round(body.size * 0.6), themes, new Set())
      : [];
    const rest = await pick(body.size - focusIds.length, null, new Set(focusIds));
    const ids = [...focusIds, ...rest].sort(() => Math.random() - 0.5);
    if (ids.length < 10)
      throw new HttpError(409, 'NO_PUZZLES', 'Not enough puzzles near your level.');
    const name = body.name?.trim() || `Woodpecker ${new Date().toISOString().slice(0, 10)}`;
    const row = await db
      .insertInto('woodpeckerSets')
      .values({ userId, name, puzzleIds: ids })
      .returning('id')
      .executeTakeFirstOrThrow();
    return { id: row.id, size: ids.length };
  });
}
