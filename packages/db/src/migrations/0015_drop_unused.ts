import { sql, type Kysely } from 'kysely';

/**
 * Blindspot was cut to four pages (D14). Drops the tables of the removed features: CCTV
 * drills, repertoire, learning resources, the local Lichess puzzle copy, play-outs, the
 * activity log and guess-the-move games. Their data is not kept; `down` cannot restore it.
 */
const TABLES = [
  'cctv_attempts',
  'repertoire_cards',
  'repertoire_moves',
  'resource_status',
  'puzzle_reviews',
  'puzzle_attempts',
  'woodpecker_sets',
  'puzzles',
  'playouts',
  'activity_log',
  'guess_games',
];

export async function up(db: Kysely<unknown>): Promise<void> {
  for (const t of TABLES) await db.schema.dropTable(t).ifExists().cascade().execute();
  await sql`update users set settings = settings - 'plan'`.execute(db);
}

export async function down(): Promise<void> {
  // One-way: the removed features and their data are gone.
}
