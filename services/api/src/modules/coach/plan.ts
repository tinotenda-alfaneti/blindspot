import { sql } from 'kysely';
import { countsForTimeClasses } from '@chesslab/chess-domain';
import { PLAN_KEYS, type PlanKey, type PlanTargets } from '@chesslab/api-contracts';
import type { DB } from '@chesslab/db';

/**
 * Default week, built around the player's routine: one rapid game a day, each reviewed
 * before the next; a short training block at home; phone puzzles on the bus; reading.
 */
export const DEFAULT_TARGETS: Record<PlanKey, number> = {
  games: 7,
  selfReviews: 7,
  exercises: 35,
  puzzles: 60,
  cctv: 15,
  endgames: 3,
  readingMinutes: 120,
  phonePuzzleDays: 5,
};

export const planTargets = (saved: Partial<Record<string, number>> | undefined) =>
  Object.fromEntries(PLAN_KEYS.map((k) => [k, saved?.[k] ?? DEFAULT_TARGETS[k]])) as Record<
    PlanKey,
    number
  >;

/** Monday 00:00 UTC of the week containing `d`. */
export function weekStart(d: Date): Date {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dow = (x.getUTCDay() + 6) % 7;
  x.setUTCDate(x.getUTCDate() - dow);
  return x;
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Per-week totals of every plan item since `since` (week start ISO date → counts). */
export async function weeklyCounts(
  db: DB,
  userId: string,
  since: Date,
  timeClasses: readonly string[],
): Promise<Map<string, Record<PlanKey, number>>> {
  const count = async (table: string, col: string, filter = sql``) =>
    (
      await sql<{ w: string; n: string }>`
        select to_char(date_trunc('week', ${sql.ref(col)}), 'YYYY-MM-DD') as w, count(*) as n
        from ${sql.table(table)}
        where user_id = ${userId} and ${sql.ref(col)} >= ${since} ${filter}
        group by 1`.execute(db)
    ).rows;
  const [exercises, puzzles, cctv, endgames, reviews, games, activity] = await Promise.all([
    count('exercise_attempts', 'created_at'),
    count('puzzle_attempts', 'created_at'),
    count('cctv_attempts', 'created_at', sql`and version = 2`),
    count('playouts', 'created_at'),
    count('self_reviews', 'submitted_at'),
    db
      .selectFrom('games')
      .select(['playedAt', 'timeControl'])
      .where('userId', '=', userId)
      .where('playedAt', '>=', since)
      .execute(),
    db
      .selectFrom('activityLog')
      .select([
        sql<string>`to_char(date_trunc('week', day), 'YYYY-MM-DD')`.as('w'),
        'kind',
        sql<string>`sum(minutes)`.as('minutes'),
        sql<string>`count(distinct day)`.as('days'),
      ])
      .where('userId', '=', userId)
      .where(sql<boolean>`day >= ${iso(since)}::date`)
      .groupBy(['w', 'kind'])
      .execute(),
  ]);
  const out = new Map<string, Record<PlanKey, number>>();
  const at = (w: string) => {
    let r = out.get(w);
    if (!r) {
      r = Object.fromEntries(PLAN_KEYS.map((k) => [k, 0])) as Record<PlanKey, number>;
      out.set(w, r);
    }
    return r;
  };
  for (const [key, rows] of [
    ['exercises', exercises],
    ['puzzles', puzzles],
    ['cctv', cctv],
    ['endgames', endgames],
    ['selfReviews', reviews],
  ] as const)
    for (const r of rows) at(r.w)[key] += Number(r.n);
  for (const g of games)
    if (g.playedAt && countsForTimeClasses(g.timeControl, timeClasses))
      at(iso(weekStart(new Date(g.playedAt)))).games++;
  for (const a of activity) {
    if (a.kind === 'reading') at(a.w).readingMinutes += Number(a.minutes);
    if (a.kind === 'phone_puzzles') at(a.w).phonePuzzleDays += Number(a.days);
  }
  return out;
}

/** Share of the plan done in a week: each item counts up to its target. */
export function completion(done: Record<PlanKey, number>, targets: PlanTargets): number {
  const keys = PLAN_KEYS.filter((k) => (targets[k] ?? 0) > 0);
  if (!keys.length) return 0;
  return keys.reduce((s, k) => s + Math.min(1, done[k] / targets[k]!), 0) / keys.length;
}
