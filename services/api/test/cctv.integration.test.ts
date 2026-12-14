import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { createDb, LOCAL_USER_ID, migrateToLatest } from '@chesslab/db';
import { buildApp } from '../src/app.js';

const url = process.env.TEST_DATABASE_URL;
// After 1. e4 e5 2. Bc4 Nc6 3. Qh5: Black (the player) must see the mate threat on f7.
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
        observed: ['e5', 'h7'],
        threatened: ['f7'],
        mateThreat: true,
        candidates: ['g7g6', 'g8f6'],
        move: 'g7g6',
        reply: 'h5f3',
        timeMs: 30_000,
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
      gameName: 'rival vs th3atarist',
      attemptsBefore: 0,
    });
    expect(JSON.stringify(body)).not.toContain('g7g6');
  });

  it('grades each step, stores it, and feeds analytics', async () => {
    const res = await attempt();
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.result).toMatchObject({
      observed: true,
      threatIdentified: true,
      candidatesRelevant: true,
      decisionReasonable: true,
      replyAnticipated: true,
      moveGrade: 'best',
    });
    expect(body.truth.mateThreats.map((m: { san: string }) => m.san)).toEqual(['Qxf7#']);
    expect(body).toMatchObject({
      moveSan: 'g6',
      candidatesSan: ['g6', 'Nf6'],
      replySan: 'Qf3',
      gameMoveSan: 'Nf6',
    });
    expect(body.lines[0]).toEqual(['g6', 'Qf3', 'Nf6']);

    const wrong = (
      await attempt({ mateThreat: false, threatened: [], move: 'g8f6', reply: null })
    ).json();
    expect(wrong.result).toMatchObject({ threatIdentified: false, decisionReasonable: false });

    const o = (await app.inject('/api/v1/analytics/overview')).json();
    expect(o.cctv.attempts).toBe(2);
    const threat = o.cctv.steps.find((s: { step: string }) => s.step === 'threatIdentified');
    expect(threat).toEqual({ step: 'threatIdentified', rate: 0.5, n: 2 });

    const next = (await app.inject('/api/v1/cctv/next')).json();
    expect(next.position.attemptsBefore).toBe(2);
  });

  it('rejects illegal moves and bad input', async () => {
    const illegal = await attempt({ move: 'e8f7' });
    expect(illegal.statusCode).toBe(400);
    expect(illegal.json().error.code).toBe('ILLEGAL_MOVE');
    expect((await attempt({ candidates: [] })).statusCode).toBe(400);
    expect((await attempt({ observed: ['z9'] })).statusCode).toBe(400);
  });
});
