import { sql } from 'kysely';
import {
  countsForTimeClasses,
  DEFAULT_TIME_CLASSES,
  gameNotes,
  noteForPly,
} from '@blindspot/chess-domain';
import type { DB } from '@blindspot/db';
import { getSettings } from '../settings/repository.js';

/** New exercises introduced per day unless the user changes it. */
export const DEFAULT_NEW_PER_DAY = 10;
/** How many recent analysed games decide which weaknesses come first. */
export const WEAKNESS_WINDOW = 20;

export interface QueueCard {
  id: string;
  category: string;
  difficulty: number;
  dueAt: Date;
  /** Attempts so far: 0 means the exercise has never been shown. */
  attempts: number;
  playedAt: Date | null;
  timeControl: string | null;
  /** The player commented on this position (e.g. in their study): it comes first. */
  noted?: boolean;
}

export interface SessionPlan {
  /** Today's exercises in the order to show them. */
  order: QueueCard[];
  reviews: number;
  /** New exercises still to come today. */
  newLeft: number;
  /** New exercises waiting for a later day. */
  backlog: number;
  newPerDay: number;
  /** Most common recent mistake types, biggest first. */
  focus: string[];
}

/**
 * Today's training: every due review first (they stop the same mistake coming back),
 * then at most `newPerDay` new exercises, biggest recent weakness first, newest game
 * first within it. New exercises from games outside the chosen time classes wait.
 */
export function planSession(
  cards: QueueCard[],
  opts: { focus: string[]; newToday: number; newPerDay: number; timeClasses: readonly string[] },
): SessionPlan {
  const rank = (c: string) => {
    const i = opts.focus.indexOf(c);
    return i === -1 ? opts.focus.length : i;
  };
  const reviews = cards
    .filter((c) => c.attempts > 0)
    .sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime() || a.difficulty - b.difficulty);
  const fresh = cards
    .filter(
      (c) => c.attempts === 0 && (c.noted || countsForTimeClasses(c.timeControl, opts.timeClasses)),
    )
    .sort(
      (a, b) =>
        Number(!!b.noted) - Number(!!a.noted) ||
        rank(a.category) - rank(b.category) ||
        (b.playedAt?.getTime() ?? 0) - (a.playedAt?.getTime() ?? 0) ||
        a.difficulty - b.difficulty,
    );
  const allowance = Math.max(0, opts.newPerDay - opts.newToday);
  const today = fresh.slice(0, allowance);
  return {
    order: [...reviews, ...today],
    reviews: reviews.length,
    newLeft: today.length,
    backlog: fresh.length - today.length,
    newPerDay: opts.newPerDay,
    focus: opts.focus,
  };
}

const startOfDay = (now: Date) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

/** Load what the planner needs and plan today's session. */
export async function loadSession(db: DB, userId: string, now: Date): Promise<SessionPlan> {
  const settings = await getSettings(db, userId);
  const timeClasses = settings.timeClasses ?? DEFAULT_TIME_CLASSES;
  const [cards, introduced, tally] = await Promise.all([
    db
      .selectFrom('exercises')
      .innerJoin('trainingCards', 'trainingCards.exerciseId', 'exercises.id')
      .innerJoin('games', 'games.id', 'exercises.gameId')
      .leftJoin('mistakes', 'mistakes.id', 'exercises.mistakeId')
      .select([
        'exercises.id',
        'exercises.category',
        // A threat exercise ranks by the mistake it came from (e.g. a hanging piece).
        'mistakes.category as mistakeCategory',
        'exercises.difficulty',
        'exercises.ply',
        'exercises.gameId',
        'trainingCards.dueAt',
        'games.playedAt',
        'games.timeControl',
        'games.notes',
        'games.pgn',
        (eb) =>
          eb
            .selectFrom('exerciseAttempts')
            .select((e) => e.fn.countAll<string>().as('n'))
            .whereRef('exerciseAttempts.exerciseId', '=', 'exercises.id')
            .as('attempts'),
      ])
      .where('exercises.userId', '=', userId)
      .where('trainingCards.dueAt', '<=', now)
      .execute(),
    db
      .selectFrom('exerciseAttempts')
      .select(sql<string>`count(distinct exercise_id)`.as('n'))
      .where('userId', '=', userId)
      .where('attemptNumber', '=', 1)
      .where('createdAt', '>=', startOfDay(now))
      .executeTakeFirstOrThrow(),
    recentWeaknesses(db, userId, timeClasses),
  ]);

  const focus = tally.map((t) => t.category);
  // The player's notes, read once per game.
  const notesByGame = new Map<string, ReturnType<typeof gameNotes>>();
  const notesOf = (c: (typeof cards)[number]) => {
    let n = notesByGame.get(c.gameId);
    if (!n) notesByGame.set(c.gameId, (n = gameNotes(c.notes, c.pgn)));
    return n;
  };

  return planSession(
    cards.map((c) => ({
      id: c.id,
      category: c.mistakeCategory ?? c.category,
      difficulty: c.difficulty,
      dueAt: new Date(c.dueAt),
      attempts: Number(c.attempts ?? 0),
      playedAt: c.playedAt ? new Date(c.playedAt) : null,
      timeControl: c.timeControl,
      noted: noteForPly(notesOf(c), c.ply) !== null,
    })),
    {
      focus,
      newToday: Number(introduced.n),
      newPerDay: settings.newPerDay ?? DEFAULT_NEW_PER_DAY,
      timeClasses,
    },
  );
}

/**
 * Serious mistakes by category in the player's last WEAKNESS_WINDOW analysed games
 * (in the chosen time classes), most frequent first.
 */
export async function recentWeaknesses(
  db: DB,
  userId: string,
  timeClasses: readonly string[],
): Promise<{ category: string; n: number }[]> {
  const ids = await recentGameIds(db, userId, timeClasses);
  if (!ids.length) return [];
  const rows = await db
    .selectFrom('mistakes')
    .select(['category', (eb) => eb.fn.countAll<string>().as('n')])
    .where('userId', '=', userId)
    .where('gameId', 'in', ids)
    .where('severity', '!=', 'inaccuracy')
    .where('category', '!=', 'unclassified')
    .groupBy('category')
    .execute();
  return rows.map((r) => ({ category: r.category, n: Number(r.n) })).sort((a, b) => b.n - a.n);
}

/** The player's last WEAKNESS_WINDOW analysed games in the chosen time classes, newest first. */
export async function recentGameIds(
  db: DB,
  userId: string,
  timeClasses: readonly string[],
): Promise<string[]> {
  const recent = await db
    .selectFrom('games')
    .select(['id', 'timeControl'])
    .where('userId', '=', userId)
    .where((eb) =>
      eb.exists(
        eb
          .selectFrom('analyses')
          .select('analyses.id')
          .whereRef('analyses.gameId', '=', 'games.id')
          .where('analyses.status', '=', 'done'),
      ),
    )
    .orderBy(sql`coalesce(played_at, imported_at)`, 'desc')
    .execute();
  return recent
    .filter((g) => countsForTimeClasses(g.timeControl, timeClasses))
    .slice(0, WEAKNESS_WINDOW)
    .map((g) => g.id);
}
