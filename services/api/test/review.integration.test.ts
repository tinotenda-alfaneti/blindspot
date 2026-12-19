import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { createDb, migrateToLatest } from '@blindspot/db';
import { buildApp } from '../src/app.js';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('self-review and clock API (postgres)', () => {
  const db = createDb(url ?? '');
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeEach(async () => {
    await migrateToLatest(db as never);
    await sql`truncate games cascade`.execute(db);
    app = await buildApp({ db });
  });
  afterAll(() => db.destroy());

  const post = (u: string, payload: object) =>
    app.inject({ method: 'POST', url: `/api/v1${u}`, payload });
  const get = (u: string) => app.inject(`/api/v1${u}`);

  it('keeps study notes and saves a self-review', async () => {
    const plain =
      '[White "th3atarist"]\n[Black "rival"]\n[UTCDate "2026.12.01"]\n\n1. e4 e5 2. Nf3 Nc6 *';
    const noted = plain.replace('2. Nf3', '2. Nf3 { I wanted to hit e5 }');
    const id = (await post('/games/import', { pgn: plain })).json().results[0].gameId;
    const again = (await post('/games/import', { pgn: noted })).json();
    expect(again.results[0]).toMatchObject({ status: 'annotated', gameId: id });

    const review = (await get(`/games/${id}/review`)).json();
    expect(review).toMatchObject({ analysed: false, submittedAt: null, comparison: null });
    expect(review.pgnNotes).toEqual([{ ply: 3, note: 'I wanted to hit e5' }]);

    const saved = (
      await app.inject({
        method: 'PUT',
        url: `/api/v1/games/${id}/review`,
        payload: { marks: [{ ply: 3, note: 'e5 hangs?' }] },
      })
    ).json();
    expect(saved.marks).toEqual([{ ply: 3, note: 'e5 hangs?' }]);
    const submitted = (await post(`/games/${id}/review/submit`, { marks: saved.marks })).json();
    expect(submitted.submittedAt).toBeTruthy();
  });

  it('attaches a study chapter with other headers to the same game, by its moves', async () => {
    const game =
      '[White "th3atarist"]\n[Black "rival"]\n[UTCDate "2026.12.01"]\n[UTCTime "10:00:00"]\n\n' +
      '1. e4 { [%clk 0:10:00] } e5 { [%clk 0:10:00] } 2. Nf3 Nc6 3. Bc4 Nf6 *';
    const id = (await post('/games/import', { pgn: game })).json().results[0].gameId;
    // A study chapter: its own headers, the same moves, the player's comments.
    const chapter =
      '[Event "My games: chapter 1"]\n[Site "https://lichess.org/study/abc"]\n\n' +
      '1. e4 e5 2. Nf3 Nc6 { Here I should check his threats } 3. Bc4 Nf6 *';
    const res = (await post('/games/import', { pgn: chapter })).json();
    expect(res).toMatchObject({ imported: 0, duplicates: 1 });
    expect(res.results[0]).toMatchObject({ status: 'annotated', gameId: id });
    expect((await get('/games')).json().total).toBe(1);
    // The original PGN (and its clocks) is kept; the notes are stored next to it.
    const row = await db.selectFrom('games').select(['pgn', 'notes']).executeTakeFirstOrThrow();
    expect(row.pgn).toContain('%clk');
    expect(row.notes).toEqual({ '4': 'Here I should check his threats' });
    expect((await get(`/games/${id}/review`)).json().pgnNotes).toEqual([
      { ply: 4, note: 'Here I should check his threats' },
    ]);
    // The same notes again change nothing; edited notes replace them.
    expect((await post('/games/import', { pgn: chapter })).json().results[0].status).toBe(
      'duplicate',
    );
    const edited = chapter.replace('check his threats', 'look at Ng5');
    expect((await post('/games/import', { pgn: edited })).json().results[0].status).toBe(
      'annotated',
    );
  });

  it('reports clock use only for analysed games with clocks', async () => {
    await post('/games/import', {
      pgn: '[White "th3atarist"]\n[Black "rival"]\n\n1. e4 { [%clk 0:10:00] } e5 { [%clk 0:10:00] } *',
    });
    expect((await get('/analytics/time')).json()).toMatchObject({ games: 0, perGame: [] });
  });

  it('no longer serves the removed features', async () => {
    for (const u of ['/cctv/next', '/plan', '/puzzles', '/playouts', '/study', '/pathways'])
      expect((await get(u)).statusCode).toBe(404);
  });
});
