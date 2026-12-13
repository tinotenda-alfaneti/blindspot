import { type Kysely } from 'kysely';

/** The user's status for each learning resource; completed_at anchors the transfer measure. */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('resource_status')
    .addColumn('user_id', 'uuid', (c) => c.notNull().references('users.id').onDelete('cascade'))
    .addColumn('resource_id', 'text', (c) => c.notNull())
    .addColumn('status', 'text', (c) => c.notNull())
    .addColumn('started_at', 'timestamptz')
    .addColumn('completed_at', 'timestamptz')
    .addColumn('updated_at', 'timestamptz', (c) => c.notNull())
    .addPrimaryKeyConstraint('resource_status_pk', ['user_id', 'resource_id'])
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('resource_status').execute();
}
