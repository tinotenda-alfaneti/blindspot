import { sql } from 'kysely';
import {
  DEFAULT_TIME_CLASSES,
  focusThemes,
  START_PUZZLE_RATING,
  THEME_LABELS,
} from '@chesslab/chess-domain';
import type { DB, PuzzleMode } from '@chesslab/db';
import { getSettings } from '../settings/repository.js';
import { recentWeaknesses } from '../training/queue.js';

export type PuzzleRow = {
  id: string;
  fen: string;
  moves: string[];
  rating: number;
  themes: string[];
  gameUrl: string;
};

const COLUMNS = ['id', 'fen', 'moves', 'rating', 'themes', 'gameUrl'] as const;

/** Current puzzle rating and how many rated attempts it is based on. */
export async function puzzleRating(db: DB, userId: string) {
  const [last, count] = await Promise.all([
    db
      .selectFrom('puzzleAttempts')
      .select('ratingAfter')
      .where('userId', '=', userId)
      .orderBy('createdAt', 'desc')
      .limit(1)
      .executeTakeFirst(),
    db
      .selectFrom('puzzleAttempts')
      .select((eb) => eb.fn.countAll<string>().as('n'))
      .where('userId', '=', userId)
      .where('mode', 'in', ['focus', 'mixed'])
      .executeTakeFirstOrThrow(),
  ]);
  return { rating: last?.ratingAfter ?? START_PUZZLE_RATING, rated: Number(count.n) };
}

export async function userFocusThemes(db: DB, userId: string): Promise<string[]> {
  const settings = await getSettings(db, userId);
  const tally = await recentWeaknesses(db, userId, settings.timeClasses ?? DEFAULT_TIME_CLASSES);
  return focusThemes(Object.fromEntries(tally.map((t) => [t.category, t.n])));
}

export const puzzleCount = async (db: DB) =>
  Number(
    (
      await db
        .selectFrom('puzzles')
        .select((eb) => eb.fn.countAll<string>().as('n'))
        .executeTakeFirstOrThrow()
    ).n,
  );

export const findPuzzle = (db: DB, id: string) =>
  db.selectFrom('puzzles').select(COLUMNS).where('id', '=', id).executeTakeFirst();

/**
 * A random puzzle in a rating band, optionally with one of `themes`, that the player
 * hasn't tried in the last 60 days. Uses the indexed random key, wrapping around once.
 */
export async function randomPuzzle(
  db: DB,
  userId: string,
  lo: number,
  hi: number,
  themes: string[] | null,
): Promise<PuzzleRow | undefined> {
  const pivot = Math.random();
  for (const [op, order] of [
    ['>=', 'asc'],
    ['<', 'desc'],
  ] as const) {
    let q = db
      .selectFrom('puzzles')
      .select(COLUMNS)
      .where('rand', op, pivot)
      .where('rating', '>=', lo)
      .where('rating', '<=', hi)
      .where((eb) =>
        eb.not(
          eb.exists(
            eb
              .selectFrom('puzzleAttempts')
              .select('puzzleAttempts.id')
              .whereRef('puzzleAttempts.puzzleId', '=', 'puzzles.id')
              .where('puzzleAttempts.userId', '=', userId)
              .where('puzzleAttempts.createdAt', '>', sql<Date>`now() - interval '60 days'`),
          ),
        ),
      );
    if (themes?.length) q = q.where(sql<boolean>`themes && ${sql.val(themes)}::text[]`);
    const row = await q.orderBy('rand', order).limit(1).executeTakeFirst();
    if (row) return row;
  }
  return undefined;
}

export async function nextReview(db: DB, userId: string, now: Date) {
  const r = await db
    .selectFrom('puzzleReviews')
    .innerJoin('puzzles', 'puzzles.id', 'puzzleReviews.puzzleId')
    .select(COLUMNS.map((c) => `puzzles.${c}` as const))
    .where('puzzleReviews.userId', '=', userId)
    .where('puzzleReviews.dueAt', '<=', now)
    .orderBy('puzzleReviews.dueAt')
    .limit(1)
    .executeTakeFirst();
  return r;
}

export async function reviewsDue(db: DB, userId: string, now: Date) {
  const r = await db
    .selectFrom('puzzleReviews')
    .select((eb) => eb.fn.countAll<string>().as('n'))
    .where('userId', '=', userId)
    .where('dueAt', '<=', now)
    .executeTakeFirstOrThrow();
  return Number(r.n);
}

/** Per set: attempts grouped by cycle. */
export async function woodpeckerSets(db: DB, userId: string) {
  const sets = await db
    .selectFrom('woodpeckerSets')
    .selectAll()
    .where('userId', '=', userId)
    .orderBy('createdAt', 'desc')
    .execute();
  if (!sets.length) return [];
  const cycles = await db
    .selectFrom('puzzleAttempts')
    .select([
      'setId',
      'cycle',
      sql<string>`count(distinct puzzle_id)`.as('done'),
      sql<string>`count(*) filter (where solved)`.as('solved'),
      sql<string>`coalesce(sum(time_ms), 0)`.as('timeMs'),
      sql<Date>`min(created_at)`.as('startedAt'),
      sql<Date>`max(created_at)`.as('lastAt'),
    ])
    .where('userId', '=', userId)
    .where(
      'setId',
      'in',
      sets.map((s) => s.id),
    )
    .groupBy(['setId', 'cycle'])
    .orderBy('cycle')
    .execute();
  return sets.map((s) => ({
    id: s.id,
    name: s.name,
    puzzleIds: s.puzzleIds,
    size: s.puzzleIds.length,
    createdAt: new Date(s.createdAt).toISOString(),
    cycles: cycles
      .filter((c) => c.setId === s.id)
      .map((c) => {
        const done = Number(c.done);
        return {
          cycle: c.cycle ?? 1,
          done,
          solved: Number(c.solved),
          timeMs: Number(c.timeMs),
          startedAt: new Date(c.startedAt).toISOString(),
          finishedAt: done >= s.puzzleIds.length ? new Date(c.lastAt).toISOString() : null,
        };
      }),
  }));
}

/** Theme accuracy over every attempt, for the themes ChessLab knows names for. */
export async function themeStats(db: DB, userId: string) {
  const rows = await db
    .selectFrom('puzzleAttempts as a')
    .innerJoin('puzzles as p', 'p.id', 'a.puzzleId')
    .innerJoin(sql<{ theme: string }>`unnest(p.themes)`.as('t'), (j) => j.onTrue())
    .select([
      sql<string>`t`.as('theme'),
      sql<string>`count(*)`.as('attempts'),
      sql<string>`count(*) filter (where a.solved)`.as('solved'),
    ])
    .where('a.userId', '=', userId)
    .groupBy(sql`t`)
    .execute();
  return rows
    .filter((r) => THEME_LABELS[r.theme])
    .map((r) => ({ theme: r.theme, attempts: Number(r.attempts), solved: Number(r.solved) }))
    .sort((a, b) => b.attempts - a.attempts);
}

export async function recentRate(db: DB, userId: string) {
  const rows = await db
    .selectFrom('puzzleAttempts')
    .select('solved')
    .where('userId', '=', userId)
    .orderBy('createdAt', 'desc')
    .limit(50)
    .execute();
  return rows.length ? rows.filter((r) => r.solved).length / rows.length : null;
}

export type { PuzzleMode };
