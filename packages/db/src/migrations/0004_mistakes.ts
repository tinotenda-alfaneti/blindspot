import { sql, type Kysely } from 'kysely';

export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('mistakes')
    .addColumn('id', 'uuid', (c) => c.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn('user_id', 'uuid', (c) => c.notNull().references('users.id').onDelete('cascade'))
    .addColumn('game_id', 'uuid', (c) => c.notNull().references('games.id').onDelete('cascade'))
    .addColumn('analysis_id', 'uuid', (c) =>
      c.notNull().references('analyses.id').onDelete('cascade'),
    )
    // Ply of the position after the mistaken move.
    .addColumn('ply', 'integer', (c) => c.notNull())
    .addColumn('side', 'text', (c) => c.notNull())
    .addColumn('fen_before', 'text', (c) => c.notNull())
    .addColumn('played_uci', 'text', (c) => c.notNull())
    .addColumn('played_san', 'text', (c) => c.notNull())
    .addColumn('best_uci', 'text', (c) => c.notNull())
    .addColumn('best_san', 'text', (c) => c.notNull())
    .addColumn('best_line', 'jsonb', (c) => c.notNull())
    .addColumn('reply_line', 'jsonb', (c) => c.notNull())
    .addColumn('severity', 'text', (c) =>
      c.notNull().check(sql`severity in ('inaccuracy', 'mistake', 'blunder')`),
    )
    .addColumn('category', 'text', (c) => c.notNull())
    .addColumn('win_before', 'real', (c) => c.notNull())
    .addColumn('win_after', 'real', (c) => c.notNull())
    .addColumn('evidence', 'jsonb', (c) => c.notNull())
    .addColumn('explanation', 'text', (c) => c.notNull())
    .addColumn('clock_ms', 'integer')
    .addColumn('created_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .addUniqueConstraint('mistakes_analysis_ply_unique', ['analysis_id', 'ply'])
    .execute();
  await db.schema
    .createIndex('mistakes_user_idx')
    .on('mistakes')
    .columns(['user_id', 'created_at'])
    .execute();
  await db.schema.createIndex('mistakes_game_idx').on('mistakes').column('game_id').execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('mistakes').execute();
}
