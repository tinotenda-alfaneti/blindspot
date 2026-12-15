import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { buildApp } from '../src/app.js';
import { createDb } from '@chesslab/db';
import { migrateToLatest } from '@chesslab/db';

const url = process.env.TEST_DATABASE_URL;

const PGN = `[Event "Rated rapid game"]
[Site "https://lichess.org/abcd1234"]
[Date "2026.11.02"]
[White "th3atarist"]
[Black "opponent"]
[Result "0-1"]

1. e4 { [%clk 0:09:58] } 1... e5 { [%clk 0:09:57] } 2. Ke3 0-1

[Event "Rated rapid game"]
[Site "https://lichess.org/efgh5678"]
[Date "2026.11.03"]
[White "opponent"]
[Black "th3atarist"]
[Result "0-1"]

1. f3 e5 2. g4 Qh4# 0-1
`;

describe.skipIf(!url)('games API (postgres)', () => {
  const db = createDb(url ?? '');
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeEach(async () => {
    await migrateToLatest(db as never);
    await sql`truncate games cascade`.execute(db);
    app = await buildApp({ db });
  });
  afterAll(() => db.destroy());

  it('imports valid games, reports invalid ones, and dedupes re-imports', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/games/import',
      payload: { pgn: PGN },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body).toMatchObject({ imported: 1, duplicates: 0, failed: 1 });
    expect(body.results[0].error).toBe('Illegal move 2. Ke3');

    const again = await app.inject({
      method: 'POST',
      url: '/api/v1/games/import',
      payload: { pgn: PGN },
    });
    expect(again.json()).toMatchObject({ imported: 0, duplicates: 1, failed: 1 });
  });

  it('lists games and returns detail with positions', async () => {
    await app.inject({ method: 'POST', url: '/api/v1/games/import', payload: { pgn: PGN } });
    const list = (await app.inject('/api/v1/games')).json();
    expect(list.total).toBe(1);
    const g = list.games[0];
    expect(g).toMatchObject({
      playerColor: 'black',
      source: 'lichess',
      plies: 4,
      result: '0-1',
      firstMove: 'f3',
    });

    const detail = (await app.inject(`/api/v1/games/${g.id}`)).json();
    expect(detail.positions).toHaveLength(5);
    expect(detail.positions[4]).toMatchObject({ moveSan: 'Qh4#', moveUci: 'd8h4' });
    expect(detail.pgn).toContain('Qh4#');
  });

  it('offers only new games in the counted time classes for analysis', async () => {
    await sql`update users set settings = settings || '{"timeClasses": ["rapid", "classical"]}'`.execute(
      db,
    );
    const game = (tc: string, moves: string) =>
      `[White "th3atarist"]
[Black "rival"]
[TimeControl "${tc}"]

${moves} *`;
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/games/import',
      payload: {
        pgn: `${game('600+5', '1. e4 e5')}

${game('180+2', '1. d4 d5')}`,
      },
    });
    const body = res.json();
    const rapid = body.results[0].gameId;
    // Rapid counts; blitz does not, so it is not offered.
    expect(body.toAnalyse).toEqual([rapid]);
  });

  it('validates input', async () => {
    const empty = await app.inject({
      method: 'POST',
      url: '/api/v1/games/import',
      payload: { pgn: '' },
    });
    expect(empty.statusCode).toBe(400);
    expect(empty.json().error.code).toBe('VALIDATION');
    expect((await app.inject('/api/v1/games/not-a-uuid')).statusCode).toBe(400);
    expect(
      (await app.inject('/api/v1/games/00000000-0000-0000-0000-00000000dead')).statusCode,
    ).toBe(404);
  });

  it('reads and updates settings', async () => {
    const put = await app.inject({
      method: 'PUT',
      url: '/api/v1/settings',
      payload: { lichessUsername: 'th3atarist', chesscomUsername: 'theAtarist263' },
    });
    expect(put.json()).toEqual({
      lichessUsername: 'th3atarist',
      chesscomUsername: 'theAtarist263',
      analyseSynced: false,
      timeClasses: ['rapid', 'classical'],
      newPerDay: 10,
    });
    const put2 = await app.inject({
      method: 'PUT',
      url: '/api/v1/settings',
      payload: { ...(put.json() as object), timeClasses: ['blitz'] },
    });
    expect(put2.json().timeClasses).toEqual(['blitz']);
    const bad = await app.inject({
      method: 'PUT',
      url: '/api/v1/settings',
      payload: { ...(put.json() as object), timeClasses: [] },
    });
    expect(bad.statusCode).toBe(400);
  });
});
