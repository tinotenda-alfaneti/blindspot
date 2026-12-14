import { sql, type Kysely } from 'kysely';

/**
 * CCTV becomes Checks, Captures, Threats, Vulnerabilities. Old attempts (the earlier
 * Observe / Threats / Candidates / Calculate steps) are kept as version 1; their columns
 * become optional, and each new step gets its own result.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .alterTable('cctv_attempts')
    .addColumn('version', 'integer', (c) => c.notNull().defaultTo(1))
    .addColumn('checks_ok', 'boolean')
    .addColumn('captures_ok', 'boolean')
    .addColumn('threats_ok', 'boolean')
    .addColumn('safe_move', 'boolean')
    .addColumn('vuln_aware', 'boolean')
    .execute();
  for (const col of ['observed', 'threat_identified', 'candidates_relevant', 'decision_reasonable'])
    await sql`alter table cctv_attempts alter column ${sql.ref(col)} drop not null`.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`delete from cctv_attempts where version > 1`.execute(db);
  for (const col of ['observed', 'threat_identified', 'candidates_relevant', 'decision_reasonable'])
    await sql`alter table cctv_attempts alter column ${sql.ref(col)} set not null`.execute(db);
  await db.schema
    .alterTable('cctv_attempts')
    .dropColumn('version')
    .dropColumn('checks_ok')
    .dropColumn('captures_ok')
    .dropColumn('threats_ok')
    .dropColumn('safe_move')
    .dropColumn('vuln_aware')
    .execute();
}
