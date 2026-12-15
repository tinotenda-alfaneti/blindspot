import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { createDb, migrateToLatest } from '@blindspot/db';
import { buildApp } from '../src/app.js';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('analysis API (postgres)', () => {
  const db = createDb(url ?? '');
  const queued: string[] = [];
  let app: Awaited<ReturnType<typeof buildApp>>;
  let gameId: string;

  beforeEach(async () => {
    await migrateToLatest(db as never);
    await sql`truncate games cascade`.execute(db);
    queued.length = 0;
    app = await buildApp({
      db,
      queue: { enqueueAnalysis: async (id) => void queued.push(id) },
      limits: { depth: 12, multipv: 3 },
    });
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/games/import',
      payload: { pgn: '1. f3 e5 2. g4 Qh4# 0-1' },
    });
    gameId = res.json().results[0].gameId;
  });
  afterAll(() => db.destroy());

  it('queues one analysis per game even when requested concurrently', async () => {
    const [a, b] = await Promise.all([
      app.inject({ method: 'POST', url: `/api/v1/games/${gameId}/analyse` }),
      app.inject({ method: 'POST', url: `/api/v1/games/${gameId}/analyse` }),
    ]);
    expect(a.statusCode).toBe(202);
    expect(a.json().analysisId).toBe(b.json().analysisId);
    expect(queued).toHaveLength(1);

    const list = (await app.inject('/api/v1/games')).json();
    expect(list.games[0].analysisStatus).toBe('queued');
  });

  it('returns analysis progress and evals', async () => {
    expect((await app.inject(`/api/v1/games/${gameId}/analysis`)).json()).toEqual({
      analysis: null,
    });
    const { analysisId } = (
      await app.inject({ method: 'POST', url: `/api/v1/games/${gameId}/analyse` })
    ).json();
    await db
      .insertInto('positionEvals')
      .values({
        analysisId,
        ply: 0,
        depth: 12,
        nodes: 1000,
        lines: JSON.stringify([{ pv: ['e2e4'], cp: 30, mate: null }]),
        terminal: null,
      })
      .execute();
    const body = (await app.inject(`/api/v1/games/${gameId}/analysis`)).json();
    expect(body.analysis).toMatchObject({
      status: 'queued',
      total: 5,
      limits: { depth: 12, multipv: 3 },
    });
    expect(body.analysis.evals[0].lines[0].cp).toBe(30);
  });

  it('analyses all games in the chosen time classes, once', async () => {
    const pgn = (tc: string, n: number) =>
      `[White "a${n}"]\n[Black "b"]\n[TimeControl "${tc}"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 ${n}. a3 1-0`;
    await app.inject({
      method: 'POST',
      url: '/api/v1/games/import',
      payload: { pgn: [pgn('900+10', 3), pgn('300+3', 4), pgn('1/86400', 5)].join('\n\n') },
    });
    const first = (await app.inject({ method: 'POST', url: '/api/v1/games/analyse-all' })).json();
    // The untimed game and the rapid one; blitz and daily are left out by default.
    expect(first).toEqual({ queued: 2, skipped: 0 });
    expect(queued).toHaveLength(2);
    const again = (await app.inject({ method: 'POST', url: '/api/v1/games/analyse-all' })).json();
    expect(again).toEqual({ queued: 0, skipped: 2 });
  });

  it('rejects unknown games', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/games/00000000-0000-0000-0000-00000000dead/analyse',
    });
    expect(res.statusCode).toBe(404);
  });
});
