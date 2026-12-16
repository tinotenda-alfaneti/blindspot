import { sql, type Kysely } from 'kysely';

/**
 * Exercises get a kind: 'move' (find the best move) or 'threat' (find what the opponent
 * threatens). One mistake can give one of each, so the unique key adds the kind.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .alterTable('exercises')
    .addColumn('kind', 'text', (c) => c.notNull().defaultTo('move'))
    .execute();
  await db.schema.alterTable('exercises').dropConstraint('exercises_game_ply_unique').execute();
  await db.schema
    .alterTable('exercises')
    .addUniqueConstraint('exercises_game_ply_kind_unique', ['game_id', 'ply', 'kind'])
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`delete from exercises where kind <> 'move'`.execute(db);
  await db.schema
    .alterTable('exercises')
    .dropConstraint('exercises_game_ply_kind_unique')
    .execute();
  await db.schema
    .alterTable('exercises')
    .addUniqueConstraint('exercises_game_ply_unique', ['game_id', 'ply'])
    .execute();
  await db.schema.alterTable('exercises').dropColumn('kind').execute();
}
