import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { createDb, LOCAL_USER_ID, migrateToLatest } from '@chesslab/db';
import { buildApp } from '../src/app.js';

const url = process.env.TEST_DATABASE_URL;
// After 1. e4 e5 2. Bc4 Nc6 3. Qh5: Black (the player) has no checks or captures; g6 and Nf6
// both threaten the queen, but only g6 also keeps f7 safe (Nf6?? allows Qxf7#).
const FEN = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3';

describe.skipIf(!url)('CCTV API (postgres)', () => {
  const db = createDb(url ?? '');
  let app: Awaited<ReturnType<typeof buildApp>>;
  let exerciseId: string;

  beforeEach(async () => {
    await migrateToLatest(db as never);
    await sql`truncate games cascade`.execute(db);
    app = await buildApp({ db });
    const imp = await app.inject({
      method: 'POST',
      url: '/api/v1/games/import',
      payload: {
        pgn: '[White "rival"]\n[Black "th3atarist"]\n[Result "1-0"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0',
      },
    });
    const gameId = imp.json().results[0].gameId;
    const analysis = await db
      .insertInto('analyses')
      .values({
        userId: LOCAL_USER_ID,
        gameId,
        status: 'done',
        limits: JSON.stringify({ depth: 18, multipv: 3 }),
        total: 8,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await db
      .insertInto('positionEvals')
      .values({
        analysisId: analysis.id,
        ply: 5,
        depth: 18,
        nodes: null,
        terminal: null,
        lines: JSON.stringify([
          { pv: ['g7g6', 'h5f3', 'g8f6'], cp: 30, mate: null },
          { pv: ['d8e7', 'g1f3'], cp: 40, mate: null },
        ]),
      })
      .execute();
    const ex = await db
      .insertInto('exercises')
      .values({
        userId: LOCAL_USER_ID,
        gameId,
        mistakeId: null,
        ply: 6,
        sideToMove: 'black',
        fen: FEN,
        positionKey: FEN,
        category: 'allowed_mate',
        prompt: 'Your opponent has a threat. Find the best move.',
        bestUci: 'g7g6',
        bestSan: 'g6',
        acceptableUci: JSON.stringify(['g7g6', 'd8e7']),
        solutionLine: JSON.stringify(['g6', 'Qf3']),
        explanation: 'Nf6 allowed Qxf7#.',
        difficulty: 1,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    exerciseId = ex.id;
  });
  afterAll(() => db.destroy());

  const attempt = (over: Record<string, unknown> = {}) =>
    app.inject({
      method: 'POST',
      url: '/api/v1/cctv/attempts',
      payload: {
        exerciseId,
        checks: [],
        captures: [],
        threats: ['g7g6'],
        move: 'g7g6',
        claimsSafe: true,
        vulnerable: [],
        timeMs: 25_000,
        ...over,
      },
    });

  it('serves the position with the opponent’s last move and no solution', async () => {
    const body = (await app.inject('/api/v1/cctv/next')).json();
    expect(body.position).toMatchObject({
      exerciseId,
      fen: FEN,
      lastMove: { uci: 'd1h5', san: 'Qh5' },
      sideToMove: 'black',
      gameName: 'rival vs Me',
      attemptsBefore: 0,
    });
    expect(JSON.stringify(body)).not.toContain('g7g6');
  });

  it('grades Checks, Captures, Threats and Vulnerabilities, stores them, and feeds analytics', async () => {
    const res = await attempt();
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.result).toMatchObject({
      checks: { ok: true, missed: [] },
      captures: { ok: true },
      threats: { ok: true, found: [{ uci: 'g7g6', san: 'g6' }] },
      safeMove: true,
      vulnAware: true,
      moveGrade: 'best',
    });
    expect(body.facts.checks).toEqual([]);
    expect(body.facts.threats.map((t: { san: string }) => t.san)).toContain('Nf6');
    expect(body).toMatchObject({ moveSan: 'g6', gameMoveSan: 'Nf6', targetMs: 30_000 });
    expect(body.lines[0]).toEqual(['g6', 'Qf3', 'Nf6']);

    // Nf6 threatens the queen too, but leaves f7: Qxf7#.
    const wrong = (await attempt({ threats: ['g8f6'], move: 'g8f6' })).json();
    expect(wrong.result).toMatchObject({
      safeMove: false,
      vulnAware: false,
      moveGrade: 'incorrect',
    });
    expect(wrong.vulnerabilities.mates.map((m: { san: string }) => m.san)).toEqual(['Qxf7#']);

    const o = (await app.inject('/api/v1/analytics/overview')).json();
    expect(o.cctv.attempts).toBe(2);
    const safe = o.cctv.steps.find((s: { step: string }) => s.step === 'safeMove');
    expect(safe).toEqual({ step: 'safeMove', rate: 0.5, n: 2 });
    expect(o.cctv.avgTimeMs).toBe(25_000);

    const next = (await app.inject('/api/v1/cctv/next')).json();
    expect(next.position.attemptsBefore).toBe(2);
  });

  it('rejects illegal moves and bad input', async () => {
    const illegal = await attempt({ move: 'e8f7' });
    expect(illegal.statusCode).toBe(400);
    expect(illegal.json().error.code).toBe('ILLEGAL_MOVE');
    expect((await attempt({ checks: ['a1a8'] })).statusCode).toBe(400);
    expect((await attempt({ vulnerable: ['z9'] })).statusCode).toBe(400);
    expect((await attempt({ claimsSafe: undefined })).statusCode).toBe(400);
  });
});
