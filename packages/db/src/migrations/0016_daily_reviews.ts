import { sql, type Kysely } from 'kysely';

/**
 * Reviews became daily: every exercise comes back the next day. Cards scheduled further
 * out (7 days and more under the old rules) are brought forward to the next day.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    update training_cards
    set due_at = least(due_at, date_trunc('day', now() at time zone 'utc') at time zone 'utc' + interval '1 day'),
        interval_days = 1`.execute(db);
}

export async function down(): Promise<void> {
  // Nothing to undo: the old due dates are not kept.
}
