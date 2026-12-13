import { sql, type Kysely } from 'kysely';

export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('exercise_attempts')
    .addColumn('id', 'uuid', (c) => c.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn('user_id', 'uuid', (c) => c.notNull().references('users.id').onDelete('cascade'))
    .addColumn('exercise_id', 'uuid', (c) =>
      c.notNull().references('exercises.id').onDelete('cascade'),
    )
    .addColumn('move_uci', 'text', (c) => c.notNull())
    .addColumn('move_san', 'text', (c) => c.notNull())
    .addColumn('grade', 'text', (c) =>
      c.notNull().check(sql`grade in ('best', 'acceptable', 'incorrect')`),
    )
    .addColumn('time_ms', 'integer', (c) => c.notNull())
    // 1 for the first time the exercise is seen; >1 means a review of a familiar position.
    .addColumn('attempt_number', 'integer', (c) => c.notNull())
    .addColumn('created_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .execute();
  await db.schema
    .createIndex('exercise_attempts_user_idx')
    .on('exercise_attempts')
    .columns(['user_id', 'created_at'])
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('exercise_attempts').execute();
}
