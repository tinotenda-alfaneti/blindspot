import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { createDb, migrateToLatest } from '@chesslab/db';
import { buildApp } from '../src/app.js';

const url = process.env.TEST_DATABASE_URL;
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const REP = `1. e4 { Take the centre. } e5 (1... c5 2. Nf3) 2. Nf3 { Attack e5. } Nc6 3. Bc4 *`;

const GAMES = `[White "th3atarist"]
[Black "a"]
[Result "1-0"]
[Date "2026.12.01"]

1. e4 e5 2. Nf3 d6 3. d4 1-0

[White "th3atarist"]
[Black "b"]
[Result "0-1"]
[Date "2026.12.02"]

1. e4 e5 2. Nf3 d6 3. Bc4 0-1

[White "th3atarist"]
[Black "c"]
[Result "1/2-1/2"]
[Date "2026.12.03"]

1. e4 c5 2. Nc3 1/2-1/2
`;

describe.skipIf(!url)('repertoire API (postgres)', () => {
  const db = createDb(url ?? '');
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeEach(async () => {
    await migrateToLatest(db as never);
    await sql`truncate games, repertoire_moves, repertoire_cards cascade`.execute(db);
    app = await buildApp({ db });
  });
  afterAll(() => db.destroy());

  const importRep = () =>
    app.inject({
      method: 'POST',
      url: '/api/v1/repertoire/import',
      payload: { color: 'white', pgn: REP },
    });

  it('imports a PGN with variations once, with reasons', async () => {
    expect((await importRep()).json()).toEqual({ added: 7, existing: 0, errors: [] });
    expect((await importRep()).json()).toMatchObject({ added: 0, existing: 7 });
    const { moves } = (await app.inject('/api/v1/repertoire?color=white')).json();
    expect(moves.find((m: { san: string }) => m.san === 'e4')).toMatchObject({
      mover: 'white',
      comment: 'Take the centre.',
      fenBefore: START,
    });
    expect((await app.inject('/api/v1/repertoire?color=black')).json().moves).toEqual([]);
  });

  it('adds moves only where the line is already prepared, and edits reasons', async () => {
    const add = (fenBefore: string, uci: string) =>
      app.inject({
        method: 'POST',
        url: '/api/v1/repertoire/moves',
        payload: { color: 'black', fenBefore, uci, comment: 'why' },
      });
    const e4 = await add(START, 'e2e4');
    expect(e4.statusCode).toBe(201);
    const c5 = await add(e4.json().fenAfter, 'c7c5');
    expect(c5.json()).toMatchObject({ san: 'c5', mover: 'black' });
    expect((await add(START, 'e2e4')).statusCode).toBe(200);

    const orphan = await add('rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1', 'd7d5');
    expect(orphan.json().error.code).toBe('NOT_IN_REPERTOIRE');
    expect((await add(START, 'e2e5')).json().error.code).toBe('ILLEGAL_MOVE');

    const patched = await app.inject({
      method: 'PATCH',
      url: `/api/v1/repertoire/moves/${c5.json().id}`,
      payload: { comment: 'Fight for d4.' },
    });
    expect(patched.json().comment).toBe('Fight for d4.');
  });

  it('deletes a move with everything only reachable through it', async () => {
    await importRep();
    const { moves } = (await app.inject('/api/v1/repertoire?color=white')).json();
    const nf3 = moves.find(
      (m: { san: string; fenBefore: string }) => m.san === 'Nf3' && m.fenBefore.includes('4p3'),
    );
    const del = await app.inject({ method: 'DELETE', url: `/api/v1/repertoire/moves/${nf3.id}` });
    expect(del.statusCode).toBe(204);
    const left = (await app.inject('/api/v1/repertoire?color=white')).json().moves;
    expect(left.map((m: { san: string }) => m.san).sort()).toEqual(['Nf3', 'c5', 'e4', 'e5']);
  });

  it('drills positions where the player moves and schedules them', async () => {
    await importRep();
    const first = (await app.inject('/api/v1/repertoire/drill/next?color=white')).json();
    // Positions where White moves: start, after 1...e5, after 2...Nc6, after 1...c5.
    expect(first.dueCount).toBe(4);
    expect(first.position).toMatchObject({ color: 'white' });

    const answer = (uci: string) =>
      app.inject({
        method: 'POST',
        url: '/api/v1/repertoire/drill',
        payload: { color: 'white', positionKey: first.position.positionKey, uci, timeMs: 2000 },
      });
    const line: string[] = first.position.line;
    const expected = { 0: 'e2e4', 2: 'g1f3', 4: 'f1c4' }[line.length] ?? 'g1f3';
    const right = (await answer(expected)).json();
    expect(right).toMatchObject({ correct: true, intervalDays: 7 });

    const next = (await app.inject('/api/v1/repertoire/drill/next?color=white')).json();
    expect(next.dueCount).toBe(3);
    const wrong = await app.inject({
      method: 'POST',
      url: '/api/v1/repertoire/drill',
      payload: {
        color: 'white',
        positionKey: next.position.positionKey,
        uci: 'a2a3',
        timeMs: 2000,
      },
    });
    expect(wrong.json()).toMatchObject({ correct: false, intervalDays: 1 });
    expect(wrong.json().expected.length).toBeGreaterThan(0);
  });

  it('compares games with the repertoire', async () => {
    await importRep();
    await app.inject({ method: 'POST', url: '/api/v1/games/import', payload: { pgn: GAMES } });
    const r = (await app.inject('/api/v1/repertoire/games?color=white')).json();
    expect(r.games).toHaveLength(3);
    const kinds = r.games.map((g: { deviation: { kind: string; played: string } }) => [
      g.deviation.kind,
      g.deviation.played,
    ]);
    expect(kinds).toEqual([
      ['you_deviated', 'Nc3'],
      ['opponent_deviated', 'd6'],
      ['opponent_deviated', 'd6'],
    ]);
    expect(r.unfamiliar[0]).toMatchObject({
      count: 2,
      line: ['e4', 'e5', 'Nf3'],
      replies: ['d6'],
    });
    expect(r.lines.find((l: { line: string[] }) => l.line.join(' ') === 'e4 e5 Nf3')).toMatchObject(
      {
        games: 2,
        score: 0.5,
      },
    );
  });
});
