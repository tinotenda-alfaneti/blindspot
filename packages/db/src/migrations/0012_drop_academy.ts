import { sql, type Kysely } from 'kysely';

/** The in-app Academy was removed in favour of external lessons (Lichess, YouTube). */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('academy_progress').ifExists().execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('academy_progress')
    .addColumn('user_id', 'uuid', (c) => c.notNull().references('users.id').onDelete('cascade'))
    .addColumn('lesson_id', 'text', (c) => c.notNull())
    .addColumn('version', 'integer', (c) => c.notNull())
    .addColumn('exercises_done', 'integer', (c) => c.notNull().defaultTo(0))
    .addColumn('mastery_correct', 'integer', (c) => c.notNull().defaultTo(0))
    .addColumn('mastery_total', 'integer', (c) => c.notNull().defaultTo(0))
    .addColumn('completed_at', 'timestamptz')
    .addColumn('updated_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .addPrimaryKeyConstraint('academy_progress_pk', ['user_id', 'lesson_id'])
    .execute();
}
