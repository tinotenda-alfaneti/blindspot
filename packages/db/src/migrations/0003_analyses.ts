import { sql, type Kysely } from 'kysely';

export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('analyses')
    .addColumn('id', 'uuid', (c) => c.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn('user_id', 'uuid', (c) => c.notNull().references('users.id').onDelete('cascade'))
    .addColumn('game_id', 'uuid', (c) => c.notNull().references('games.id').onDelete('cascade'))
    .addColumn('status', 'text', (c) =>
      c.notNull().check(sql`status in ('queued', 'running', 'done', 'failed')`),
    )
    .addColumn('engine_name', 'text')
    .addColumn('engine_version', 'text')
    .addColumn('limits', 'jsonb', (c) => c.notNull())
    .addColumn('progress', 'integer', (c) => c.notNull().defaultTo(0))
    .addColumn('total', 'integer', (c) => c.notNull())
    .addColumn('error', 'text')
    .addColumn('created_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .addColumn('started_at', 'timestamptz')
    .addColumn('finished_at', 'timestamptz')
    .execute();
  await db.schema
    .createIndex('analyses_game_idx')
    .on('analyses')
    .columns(['game_id', 'created_at'])
    .execute();
  // At most one queued/running analysis per game, even under concurrent requests.
  await sql`create unique index analyses_one_active_idx on analyses (game_id) where status in ('queued', 'running')`.execute(
    db,
  );

  await db.schema
    .createTable('position_evals')
    .addColumn('analysis_id', 'uuid', (c) =>
      c.notNull().references('analyses.id').onDelete('cascade'),
    )
    .addColumn('ply', 'integer', (c) => c.notNull())
    .addColumn('depth', 'integer', (c) => c.notNull())
    .addColumn('nodes', 'bigint')
    // [{ pv: string[] (UCI), cp: number | null, mate: number | null }], White's point of view.
    .addColumn('lines', 'jsonb', (c) => c.notNull())
    // 'checkmate' | 'stalemate' when the position is terminal (no engine search).
    .addColumn('terminal', 'text')
    .addPrimaryKeyConstraint('position_evals_pk', ['analysis_id', 'ply'])
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('position_evals').execute();
  await db.schema.dropTable('analyses').execute();
}
