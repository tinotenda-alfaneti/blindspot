import { afterAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { createDb } from '../src/db/database.js';
import { migrateToLatest } from '../src/db/migrate.js';
import { LOCAL_USER_ID } from '../src/db/schema.js';

const url = process.env.DATABASE_URL;

describe.skipIf(!url)('database integration', () => {
  const db = createDb(url ?? '');
  afterAll(() => db.destroy());

  it('migrations are idempotent and seed the local user', async () => {
    await migrateToLatest(db as never);
    expect(await migrateToLatest(db as never)).toEqual([]);
    const user = await db
      .selectFrom('users')
      .selectAll()
      .where('id', '=', LOCAL_USER_ID)
      .executeTakeFirstOrThrow();
    expect(user.settings.lichessUsername).toBe('th3atarist');
  });

  it('readiness is ready against real postgres', async () => {
    const app = await buildApp({ db });
    const res = await app.inject('/api/v1/health/ready');
    expect(res.statusCode).toBe(200);
    expect(res.json().migration).toBeTruthy();
  });
});
