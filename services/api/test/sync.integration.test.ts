import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { buildApp } from '../src/app.js';
import { createDb, LOCAL_USER_ID, migrateToLatest } from '@blindspot/db';
import type { FetchLike } from '../src/modules/sync/clients.js';

const url = process.env.TEST_DATABASE_URL;

const LICHESS_PGN = `[Event "Rated blitz game"]
[Site "https://lichess.org/aaaa1111"]
[Date "2026.12.01"]
[White "th3atarist"]
[Black "opponent"]
[Result "1-0"]

1. e4 { [%clk 0:02:59] } 1... e5 { [%clk 0:02:58] } 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0

[Event "Rated blitz game"]
[Site "https://lichess.org/bbbb2222"]
[Date "2026.12.02"]
[White "opponent"]
[Black "th3atarist"]
[Result "0-1"]

1. f3 e5 2. g4 Qh4# 0-1

[Event "Casual game"]
[Site "https://lichess.org/cccc3333"]
[Variant "Chess960"]
[White "opponent"]
[Black "th3atarist"]
[Result "1-0"]

1. e4 1-0
`;

describe.skipIf(!url)('sync API (postgres, mocked sites)', () => {
  const db = createDb(url ?? '');
  const calls: string[] = [];
  const fetch: FetchLike = async (u) => {
    calls.push(u);
    const ok = u.startsWith('https://lichess.org/api/games/user/th3atarist');
    return {
      ok,
      status: ok ? 200 : 404,
      text: async () => (ok ? LICHESS_PGN : ''),
      json: async () => ({}),
    };
  };
  const queued: string[] = [];
  let app: Awaited<ReturnType<typeof buildApp>>;

  // The seeded settings; restored after the suite so other tests see them unchanged.
  const resetSettings = () =>
    db
      .updateTable('users')
      .set({
        settings: JSON.stringify({
          lichessUsername: 'th3atarist',
          chesscomUsername: 'theAtarist263',
        }),
      })
      .where('id', '=', LOCAL_USER_ID)
      .execute();

  beforeEach(async () => {
    await migrateToLatest(db as never);
    await sql`truncate games cascade`.execute(db);
    await resetSettings();
    calls.length = 0;
    queued.length = 0;
    app = await buildApp({
      db,
      fetch,
      queue: { enqueueAnalysis: async (id) => void queued.push(id) },
    });
  });
  afterAll(async () => {
    await resetSettings();
    await db.destroy();
  });

  it('imports finished standard games, then syncs incrementally without duplicates', async () => {
    const before = await app.inject('/api/v1/sync/status');
    expect(before.json().lichess).toEqual({ username: 'th3atarist', lastSyncedAt: null });

    const first = await app.inject({ method: 'POST', url: '/api/v1/sync/lichess' });
    expect(first.statusCode).toBe(200);
    expect(first.json()).toMatchObject({
      source: 'lichess',
      fetched: 2,
      skipped: 1,
      imported: 2,
      duplicates: 0,
      queuedForAnalysis: 0,
    });
    expect(new URL(calls[0]!).searchParams.has('since')).toBe(false);
    expect(queued).toHaveLength(0);

    const games = (await app.inject('/api/v1/games')).json();
    expect(games.total).toBe(2);
    expect(games.games.every((g: { source: string }) => g.source === 'lichess')).toBe(true);

    const second = await app.inject({ method: 'POST', url: '/api/v1/sync/lichess' });
    expect(second.json()).toMatchObject({ imported: 0, duplicates: 2 });
    const since = Number(new URL(calls[1]!).searchParams.get('since'));
    expect(since).toBeLessThan(Date.parse(first.json().lastSyncedAt));

    const status = (await app.inject('/api/v1/sync/status')).json();
    expect(status.lichess.lastSyncedAt).toBe(second.json().lastSyncedAt);
    expect(status.chesscom.lastSyncedAt).toBeNull();
  });

  it('queues analysis of synced games only when the setting is on', async () => {
    await app.inject({
      method: 'PUT',
      url: '/api/v1/settings',
      payload: {
        lichessUsername: 'th3atarist',
        chesscomUsername: 'theAtarist263',
        analyseSynced: true,
      },
    });
    const res = await app.inject({ method: 'POST', url: '/api/v1/sync/lichess' });
    expect(res.json()).toMatchObject({ imported: 2, queuedForAnalysis: 2 });
    expect(queued).toHaveLength(2);
  });

  it('reports a missing username and an unknown user clearly', async () => {
    await app.inject({
      method: 'PUT',
      url: '/api/v1/settings',
      payload: { lichessUsername: '', chesscomUsername: 'theAtarist263' },
    });
    const none = await app.inject({ method: 'POST', url: '/api/v1/sync/lichess' });
    expect(none.statusCode).toBe(400);
    expect(none.json().error.code).toBe('NO_USERNAME');

    const unknown = await app.inject({ method: 'POST', url: '/api/v1/sync/chesscom' });
    expect(unknown.statusCode).toBe(404);
    expect(unknown.json().error.code).toBe('USER_NOT_FOUND');

    const bad = await app.inject({ method: 'POST', url: '/api/v1/sync/fics' });
    expect(bad.statusCode).toBe(400);
  });
});
