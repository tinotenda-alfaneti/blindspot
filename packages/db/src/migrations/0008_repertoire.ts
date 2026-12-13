import { sql, type Kysely } from 'kysely';

export async function up(db: Kysely<unknown>): Promise<void> {
  // One row per prepared move, keyed by the position it is played from (transpositions merge).
  await db.schema
    .createTable('repertoire_moves')
    .addColumn('id', 'uuid', (c) => c.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn('user_id', 'uuid', (c) => c.notNull().references('users.id').onDelete('cascade'))
    .addColumn('color', 'text', (c) => c.notNull().check(sql`color in ('white', 'black')`))
    .addColumn('parent_key', 'text', (c) => c.notNull())
    .addColumn('fen_before', 'text', (c) => c.notNull())
    .addColumn('move_uci', 'text', (c) => c.notNull())
    .addColumn('move_san', 'text', (c) => c.notNull())
    .addColumn('position_key', 'text', (c) => c.notNull())
    .addColumn('fen_after', 'text', (c) => c.notNull())
    .addColumn('mover', 'text', (c) => c.notNull().check(sql`mover in ('white', 'black')`))
    .addColumn('comment', 'text', (c) => c.notNull().defaultTo(''))
    .addColumn('created_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .addUniqueConstraint('repertoire_moves_unique', ['user_id', 'color', 'parent_key', 'move_uci'])
    .execute();

  // Drill cards: one per position where the player has a prepared move.
  await db.schema
    .createTable('repertoire_cards')
    .addColumn('user_id', 'uuid', (c) => c.notNull().references('users.id').onDelete('cascade'))
    .addColumn('color', 'text', (c) => c.notNull())
    .addColumn('position_key', 'text', (c) => c.notNull())
    .addColumn('fen', 'text', (c) => c.notNull())
    .addColumn('due_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .addColumn('interval_days', 'integer', (c) => c.notNull().defaultTo(0))
    .addColumn('reps', 'integer', (c) => c.notNull().defaultTo(0))
    .addColumn('lapses', 'integer', (c) => c.notNull().defaultTo(0))
    .addColumn('last_reviewed_at', 'timestamptz')
    .addPrimaryKeyConstraint('repertoire_cards_pk', ['user_id', 'color', 'position_key'])
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('repertoire_cards').execute();
  await db.schema.dropTable('repertoire_moves').execute();
}
