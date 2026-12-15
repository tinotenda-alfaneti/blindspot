import { sql, type Kysely } from 'kysely';

/**
 * Coaching: a local copy of the Lichess puzzle database with the player's attempts,
 * reviews and Woodpecker sets; play-outs against the engine; self-reviews of games; a
 * log for training done away from Blindspot; and guess-the-move study games.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  const user = 'user_id';

  await db.schema
    .createTable('puzzles')
    .addColumn('id', 'text', (c) => c.primaryKey())
    .addColumn('fen', 'text', (c) => c.notNull())
    .addColumn('moves', sql`text[]`, (c) => c.notNull())
    .addColumn('rating', 'integer', (c) => c.notNull())
    .addColumn('rating_dev', 'integer', (c) => c.notNull())
    .addColumn('popularity', 'integer', (c) => c.notNull())
    .addColumn('plays', 'integer', (c) => c.notNull())
    .addColumn('themes', sql`text[]`, (c) => c.notNull())
    .addColumn('game_url', 'text', (c) => c.notNull())
    .addColumn('opening_tags', sql`text[]`, (c) => c.notNull())
    // Random key so a random puzzle in a rating band is an index range scan.
    .addColumn('rand', 'real', (c) => c.notNull().defaultTo(sql`random()`))
    .execute();
  await db.schema.createIndex('puzzles_rand').on('puzzles').column('rand').execute();
  await db.schema.createIndex('puzzles_rating').on('puzzles').column('rating').execute();
  await sql`create index puzzles_themes on puzzles using gin (themes)`.execute(db);

  await db.schema
    .createTable('woodpecker_sets')
    .addColumn('id', 'uuid', (c) => c.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn(user, 'uuid', (c) => c.notNull().references('users.id').onDelete('cascade'))
    .addColumn('name', 'text', (c) => c.notNull())
    .addColumn('puzzle_ids', sql`text[]`, (c) => c.notNull())
    .addColumn('created_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .execute();

  await db.schema
    .createTable('puzzle_attempts')
    .addColumn('id', 'uuid', (c) => c.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn(user, 'uuid', (c) => c.notNull().references('users.id').onDelete('cascade'))
    .addColumn('puzzle_id', 'text', (c) => c.notNull())
    .addColumn('mode', 'text', (c) => c.notNull())
    .addColumn('set_id', 'uuid', (c) => c.references('woodpecker_sets.id').onDelete('cascade'))
    .addColumn('cycle', 'integer')
    .addColumn('solved', 'boolean', (c) => c.notNull())
    .addColumn('time_ms', 'integer', (c) => c.notNull())
    .addColumn('rating_before', 'integer', (c) => c.notNull())
    .addColumn('rating_after', 'integer', (c) => c.notNull())
    .addColumn('created_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .execute();
  await db.schema
    .createIndex('puzzle_attempts_user_time')
    .on('puzzle_attempts')
    .columns(['user_id', 'created_at'])
    .execute();

  await db.schema
    .createTable('puzzle_reviews')
    .addColumn(user, 'uuid', (c) => c.notNull().references('users.id').onDelete('cascade'))
    .addColumn('puzzle_id', 'text', (c) => c.notNull())
    .addColumn('due_at', 'timestamptz', (c) => c.notNull())
    .addColumn('interval_days', 'integer', (c) => c.notNull())
    .addColumn('lapses', 'integer', (c) => c.notNull().defaultTo(0))
    .addPrimaryKeyConstraint('puzzle_reviews_pk', ['user_id', 'puzzle_id'])
    .execute();

  await db.schema
    .createTable('playouts')
    .addColumn('id', 'uuid', (c) => c.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn(user, 'uuid', (c) => c.notNull().references('users.id').onDelete('cascade'))
    .addColumn('kind', 'text', (c) => c.notNull())
    .addColumn('ref', 'text', (c) => c.notNull())
    .addColumn('start_fen', 'text', (c) => c.notNull())
    .addColumn('side', 'text', (c) => c.notNull())
    .addColumn('goal', 'text', (c) => c.notNull())
    .addColumn('level', 'text', (c) => c.notNull())
    .addColumn('moves', sql`text[]`, (c) => c.notNull())
    .addColumn('result', 'text', (c) => c.notNull())
    .addColumn('reason', 'text', (c) => c.notNull())
    .addColumn('created_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .execute();

  await db.schema
    .createTable('self_reviews')
    .addColumn('game_id', 'uuid', (c) => c.primaryKey().references('games.id').onDelete('cascade'))
    .addColumn(user, 'uuid', (c) => c.notNull().references('users.id').onDelete('cascade'))
    .addColumn('marks', 'jsonb', (c) => c.notNull().defaultTo(sql`'[]'::jsonb`))
    .addColumn('submitted_at', 'timestamptz')
    .addColumn('updated_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .execute();

  await db.schema
    .createTable('activity_log')
    .addColumn('id', 'uuid', (c) => c.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn(user, 'uuid', (c) => c.notNull().references('users.id').onDelete('cascade'))
    .addColumn('kind', 'text', (c) => c.notNull())
    .addColumn('minutes', 'integer', (c) => c.notNull())
    .addColumn('note', 'text', (c) => c.notNull().defaultTo(''))
    .addColumn('day', 'date', (c) => c.notNull())
    .addColumn('created_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .execute();

  await db.schema
    .createTable('guess_games')
    .addColumn('id', 'uuid', (c) => c.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn(user, 'uuid', (c) => c.notNull().references('users.id').onDelete('cascade'))
    .addColumn('title', 'text', (c) => c.notNull())
    .addColumn('pgn', 'text', (c) => c.notNull())
    .addColumn('side', 'text', (c) => c.notNull())
    .addColumn('total', 'integer', (c) => c.notNull())
    .addColumn('best_matched', 'integer')
    .addColumn('last_matched', 'integer')
    .addColumn('attempts', 'integer', (c) => c.notNull().defaultTo(0))
    .addColumn('created_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .addColumn('updated_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  for (const t of [
    'guess_games',
    'activity_log',
    'self_reviews',
    'playouts',
    'puzzle_reviews',
    'puzzle_attempts',
    'woodpecker_sets',
    'puzzles',
  ])
    await db.schema.dropTable(t).execute();
}
