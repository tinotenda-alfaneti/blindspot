import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { ResourceCatalogue, type ResourceFile } from '@chesslab/api-contracts';
import { createDb, LOCAL_USER_ID, migrateToLatest } from '@chesslab/db';
import { buildApp } from '../src/app.js';
import { loadLessons } from '../src/modules/academy/content.js';
import { loadCatalogue } from '../src/modules/pathways/catalogue.js';

const url = process.env.TEST_DATABASE_URL;
const content = (f: string) => fileURLToPath(new URL(`../../../content/${f}`, import.meta.url));

describe('resource catalogue', () => {
  it('serves only verified external resources and internal lessons that exist', async () => {
    const { lessons } = await loadLessons(content('academy'));
    const { resources, problems } = await loadCatalogue(
      content('resources.json'),
      lessons.map((l) => l.id),
    );
    expect(problems).toEqual([]);
    expect(resources.length).toBeGreaterThan(0);
    for (const r of resources) {
      if (r.source !== 'chesslab') expect(r.lastVerified).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('candidates are well-formed https links to lichess.org', () => {
    const candidates = ResourceCatalogue.parse(
      JSON.parse(readFileSync(content('resources.candidates.json'), 'utf8')),
    );
    for (const c of candidates) expect(new URL(c.url).hostname).toBe('lichess.org');
  });

  it('rejects unverified external resources', async () => {
    const tmp = fileURLToPath(new URL('./tmp-resources.json', import.meta.url));
    const { writeFileSync, rmSync } = await import('node:fs');
    writeFileSync(
      tmp,
      JSON.stringify([
        {
          id: 'x',
          title: 'x',
          url: 'https://lichess.org/x',
          source: 'official',
          topic: 't',
          needs: ['tactics'],
          difficulty: 'beginner',
          type: 'puzzles',
          why: 'w',
          learn: 'l',
          lastVerified: null,
        },
      ]),
    );
    try {
      expect((await loadCatalogue(tmp, [])).problems).toEqual(['x: not verified']);
    } finally {
      rmSync(tmp);
    }
  });
});

const resource = (id: string, needs: ResourceFile['needs']): ResourceFile => ({
  id,
  title: id,
  url: `https://lichess.org/${id}`,
  source: 'official',
  topic: 't',
  needs,
  difficulty: 'beginner',
  prerequisites: [],
  type: 'puzzles',
  why: 'why',
  learn: 'learn',
  lastVerified: '2026-12-13',
});

// Four games where White (the player) hangs material; each yields a hanging_piece mistake.
const games = Array.from(
  { length: 4 },
  (_, i) =>
    `[White "th3atarist"]\n[Black "o${i}"]\n[Result "0-1"]\n[Date "2026.12.0${i + 1}"]\n\n1. e4 e5 0-1\n`,
).join('\n');

describe.skipIf(!url)('pathways API (postgres)', () => {
  const db = createDb(url ?? '');
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeEach(async () => {
    await migrateToLatest(db as never);
    await sql`truncate games, resource_status cascade`.execute(db);
    app = await buildApp({
      db,
      resources: [resource('hanging', ['hanging_pieces']), resource('forks', ['tactics'])],
    });
    const imp = (
      await app.inject({ method: 'POST', url: '/api/v1/games/import', payload: { pgn: games } })
    ).json();
    for (const r of imp.results) {
      const a = await db
        .insertInto('analyses')
        .values({
          userId: LOCAL_USER_ID,
          gameId: r.gameId,
          status: 'done',
          limits: JSON.stringify({ depth: 18, multipv: 3 }),
          total: 3,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      const m = await db
        .insertInto('mistakes')
        .values({
          userId: LOCAL_USER_ID,
          gameId: r.gameId,
          analysisId: a.id,
          ply: 1,
          side: 'white',
          severity: 'blunder',
          category: 'hanging_piece',
          playedUci: 'e2e4',
          playedSan: 'e4',
          bestUci: 'd2d4',
          bestSan: 'd4',
          winBefore: 50,
          winAfter: 10,
          evidence: JSON.stringify({}),
          explanation: 'x',
          fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
          bestLine: JSON.stringify([]),
          replyLine: JSON.stringify([]),
          clockMs: null,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      const ex = await db
        .insertInto('exercises')
        .values({
          userId: LOCAL_USER_ID,
          gameId: r.gameId,
          mistakeId: m.id,
          ply: 1,
          sideToMove: 'white',
          fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
          positionKey: 'k',
          category: 'hanging_piece',
          prompt: 'p',
          bestUci: 'd2d4',
          bestSan: 'd4',
          acceptableUci: JSON.stringify(['d2d4']),
          solutionLine: JSON.stringify(['d4']),
          explanation: 'x',
          difficulty: 1,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await db
        .insertInto('trainingCards')
        .values({ exerciseId: ex.id, userId: LOCAL_USER_ID, dueAt: new Date('2027-06-01') })
        .execute();
    }
  });
  afterAll(() => db.destroy());

  it('recommends a resource for a recurring weakness, with the reason', async () => {
    const p = (await app.inject('/api/v1/pathways')).json();
    expect(p.analysedGames).toBe(4);
    expect(p.needs[0]).toMatchObject({ key: 'hanging_pieces', gamesWith: 4, persistent: true });
    expect(p.recommendations).toHaveLength(1);
    expect(p.recommendations[0]).toMatchObject({
      resource: { id: 'hanging' },
      status: null,
      exercisesAvailable: 4,
    });
  });

  it('tracks status, queues related exercises on completion, and reports transfer', async () => {
    const set = (id: string, status: string | null) =>
      app.inject({ method: 'PUT', url: `/api/v1/pathways/resources/${id}`, payload: { status } });
    expect((await set('hanging', 'started')).json()).toEqual({
      status: 'started',
      exercisesQueued: 0,
    });
    expect((await set('hanging', 'completed')).json()).toEqual({
      status: 'completed',
      exercisesQueued: 4,
    });
    expect((await set('hanging', 'completed')).json().exercisesQueued).toBe(0);

    const p = (await app.inject('/api/v1/pathways')).json();
    expect(p.statuses).toEqual({ hanging: 'completed' });
    expect(p.recommendations).toEqual([]); // nothing else covers this need
    expect(p.transfer[0]).toMatchObject({
      resource: { id: 'hanging' },
      before: { games: 4, withNeed: 4, rate: 1 },
      after: { games: 0, rate: null },
    });

    expect((await set('nope', 'started')).statusCode).toBe(404);
    expect((await set('hanging', null)).json()).toEqual({ status: null, exercisesQueued: 0 });
  });
});
