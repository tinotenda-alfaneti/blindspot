import { sql, type Kysely } from 'kysely';

export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('games')
    .addColumn('id', 'uuid', (c) => c.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn('user_id', 'uuid', (c) => c.notNull().references('users.id').onDelete('cascade'))
    .addColumn('pgn', 'text', (c) => c.notNull())
    .addColumn('headers', 'jsonb', (c) => c.notNull())
    .addColumn('hash', 'text', (c) => c.notNull())
    .addColumn('white', 'text', (c) => c.notNull())
    .addColumn('black', 'text', (c) => c.notNull())
    .addColumn('result', 'text', (c) => c.notNull())
    .addColumn('source', 'text', (c) => c.notNull())
    .addColumn('played_at', 'timestamptz')
    .addColumn('eco', 'text')
    .addColumn('opening', 'text')
    .addColumn('time_control', 'text')
    .addColumn('player_color', 'text', (c) => c.check(sql`player_color in ('white', 'black')`))
    .addColumn('start_fen', 'text', (c) => c.notNull())
    .addColumn('plies', 'integer', (c) => c.notNull())
    .addColumn('imported_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .addUniqueConstraint('games_user_hash_unique', ['user_id', 'hash'])
    .execute();
  await db.schema
    .createIndex('games_user_played_idx')
    .on('games')
    .columns(['user_id', 'played_at'])
    .execute();

  await db.schema
    .createTable('positions')
    .addColumn('game_id', 'uuid', (c) => c.notNull().references('games.id').onDelete('cascade'))
    .addColumn('ply', 'integer', (c) => c.notNull())
    .addColumn('fen', 'text', (c) => c.notNull())
    .addColumn('position_key', 'text', (c) => c.notNull())
    .addColumn('move_uci', 'text')
    .addColumn('move_san', 'text')
    .addColumn('clock_ms', 'integer')
    .addPrimaryKeyConstraint('positions_pk', ['game_id', 'ply'])
    .execute();
  await db.schema.createIndex('positions_key_idx').on('positions').column('position_key').execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('positions').execute();
  await db.schema.dropTable('games').execute();
}
