import { sql, type Kysely } from 'kysely';

export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('exercises')
    .addColumn('id', 'uuid', (c) => c.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn('user_id', 'uuid', (c) => c.notNull().references('users.id').onDelete('cascade'))
    .addColumn('game_id', 'uuid', (c) => c.notNull().references('games.id').onDelete('cascade'))
    // Kept (as null) if a re-analysis no longer flags the move, so attempt history survives.
    .addColumn('mistake_id', 'uuid', (c) => c.references('mistakes.id').onDelete('set null'))
    // Ply of the position after the mistaken move; the exercise position is ply - 1.
    .addColumn('ply', 'integer', (c) => c.notNull())
    .addColumn('side_to_move', 'text', (c) => c.notNull())
    .addColumn('fen', 'text', (c) => c.notNull())
    .addColumn('position_key', 'text', (c) => c.notNull())
    .addColumn('category', 'text', (c) => c.notNull())
    .addColumn('prompt', 'text', (c) => c.notNull())
    .addColumn('best_uci', 'text', (c) => c.notNull())
    .addColumn('best_san', 'text', (c) => c.notNull())
    .addColumn('acceptable_uci', 'jsonb', (c) => c.notNull())
    .addColumn('solution_line', 'jsonb', (c) => c.notNull())
    .addColumn('explanation', 'text', (c) => c.notNull())
    .addColumn('difficulty', 'integer', (c) => c.notNull())
    .addColumn('created_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .addUniqueConstraint('exercises_game_ply_unique', ['game_id', 'ply'])
    .execute();

  await db.schema
    .createTable('training_cards')
    .addColumn('exercise_id', 'uuid', (c) =>
      c.primaryKey().references('exercises.id').onDelete('cascade'),
    )
    .addColumn('user_id', 'uuid', (c) => c.notNull().references('users.id').onDelete('cascade'))
    .addColumn('due_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .addColumn('interval_days', 'real', (c) => c.notNull().defaultTo(0))
    .addColumn('reps', 'integer', (c) => c.notNull().defaultTo(0))
    .addColumn('lapses', 'integer', (c) => c.notNull().defaultTo(0))
    .addColumn('last_reviewed_at', 'timestamptz')
    .execute();
  await db.schema
    .createIndex('training_cards_due_idx')
    .on('training_cards')
    .columns(['user_id', 'due_at'])
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('training_cards').execute();
  await db.schema.dropTable('exercises').execute();
}
