import { sql, type Kysely } from 'kysely';

/** One row per Chess CCTV attempt, with each step's result kept separately for analytics. */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('cctv_attempts')
    .addColumn('id', 'uuid', (c) => c.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn('user_id', 'uuid', (c) => c.notNull().references('users.id').onDelete('cascade'))
    .addColumn('exercise_id', 'uuid', (c) =>
      c.notNull().references('exercises.id').onDelete('cascade'),
    )
    .addColumn('answer', 'jsonb', (c) => c.notNull())
    .addColumn('observed', 'boolean', (c) => c.notNull())
    .addColumn('threat_identified', 'boolean', (c) => c.notNull())
    // Null when nothing was hanging / the engine had no line for the chosen move.
    .addColumn('hanging_recognised', 'boolean')
    .addColumn('candidates_relevant', 'boolean', (c) => c.notNull())
    .addColumn('decision_reasonable', 'boolean', (c) => c.notNull())
    .addColumn('reply_anticipated', 'boolean')
    .addColumn('move_uci', 'text', (c) => c.notNull())
    .addColumn('time_ms', 'integer', (c) => c.notNull())
    .addColumn('created_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .execute();
  await db.schema
    .createIndex('cctv_attempts_user_idx')
    .on('cctv_attempts')
    .columns(['user_id', 'created_at'])
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('cctv_attempts').execute();
}
