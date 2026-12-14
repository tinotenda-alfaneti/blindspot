import { type Kysely } from 'kysely';

/** Which version of the mistake rules produced an analysis' mistakes (re-reviewed when outdated). */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .alterTable('analyses')
    .addColumn('classifier_version', 'integer', (c) => c.notNull().defaultTo(0))
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.alterTable('analyses').dropColumn('classifier_version').execute();
}
