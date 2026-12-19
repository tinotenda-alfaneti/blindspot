import type { Kysely } from 'kysely';

/**
 * The player's own notes on a game, by ply (e.g. from their Lichess study), kept apart from
 * the PGN so an annotated copy never replaces the original (and its clock times).
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema.alterTable('games').addColumn('notes', 'jsonb').execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.alterTable('games').dropColumn('notes').execute();
}
