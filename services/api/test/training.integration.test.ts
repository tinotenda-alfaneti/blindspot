import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { createDb, LOCAL_USER_ID, migrateToLatest } from '@blindspot/db';
import { buildApp } from '../src/app.js';

const url = process.env.TEST_DATABASE_URL;
const FEN = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 2 3';

describe.skipIf(!url)('training API (postgres)', () => {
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
      payload: { pgn: '[White "th3atarist"]\n[Black "rival"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 *' },
    });
    const gameId = imp.json().results[0].gameId;
    const ex = await db
      .insertInto('exercises')
      .values({
        userId: LOCAL_USER_ID,
        gameId,
        mistakeId: null,
        ply: 6,
        sideToMove: 'white',
        fen: FEN,
        positionKey: FEN,
        category: 'missed_mate',
        prompt: 'There is a forced checkmate. Find the first move.',
        bestUci: 'h5f7',
        bestSan: 'Qxf7#',
        acceptableUci: JSON.stringify(['h5f7']),
        solutionLine: JSON.stringify(['Qxf7#']),
        explanation: 'You had a forced mate in one: Qxf7#.',
        difficulty: 1,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    exerciseId = ex.id;
    await db.insertInto('trainingCards').values({ exerciseId, userId: LOCAL_USER_ID }).execute();
  });
  afterAll(() => db.destroy());

  const attempt = (moveUci: string, timeMs = 4000) =>
    app.inject({
      method: 'POST',
      url: '/api/v1/training/attempts',
      payload: { exerciseId, moveUci, timeMs },
    });

  it('serves the due exercise without its solution', async () => {
    const body = (await app.inject('/api/v1/training/next')).json();
    expect(body.dueCount).toBe(1);
    expect(body.exercise).toMatchObject({
      id: exerciseId,
      fen: FEN,
      gameName: 'Me vs rival',
      seenBefore: false,
    });
    expect(JSON.stringify(body)).not.toContain('h5f7');
    expect(JSON.stringify(body)).not.toContain('Qxf7');
  });

  it('grades a correct answer and brings it back tomorrow', async () => {
    const res = (await attempt('h5f7')).json();
    expect(res).toMatchObject({
      grade: 'best',
      playedSan: 'Qxf7#',
      intervalDays: 1,
      gameMoveSan: 'Nf6',
    });
    expect(new Date(res.nextDueAt).getUTCHours()).toBe(0);
    expect(res).toHaveProperty('tactic');
    const next = (await app.inject('/api/v1/training/next')).json();
    expect(next.exercise).toBeNull();
    expect(next.nextDueAt).toBeTruthy();
  });

  it('grades a wrong answer, schedules tomorrow, and records history', async () => {
    const res = (await attempt('d2d3')).json();
    expect(res).toMatchObject({ grade: 'incorrect', bestSan: 'Qxf7#', intervalDays: 1 });
    // From the board: d3 leaves nothing hanging, but misses the mate.
    expect(res.yourMove).toEqual({
      kind: 'misses',
      san: 'd3',
      text: 'd3: nothing hangs after it, but it misses what the position offers.',
      exchange: null,
    });
    expect(res.exchanges).toEqual({ game: null, best: null });
    await attempt('h5f7');
    const hist = (await app.inject('/api/v1/training/history')).json();
    expect(
      hist.attempts.map((a: { attemptNumber: number; grade: string }) => [
        a.attemptNumber,
        a.grade,
      ]),
    ).toEqual([
      [2, 'best'],
      [1, 'incorrect'],
    ]);
  });

  it('checks puzzle steps and hints without recording or revealing', async () => {
    const check = (moves: string[]) =>
      app.inject({
        method: 'POST',
        url: `/api/v1/training/exercises/${exerciseId}/check`,
        payload: { moves },
      });
    expect((await check(['d2d3'])).json()).toEqual({ status: 'wrong' });
    expect((await check(['h5f7'])).json()).toEqual({ status: 'solved', alternative: false });
    expect((await check(['h5h8'])).statusCode).toBe(400);
    const hint = (level: number) =>
      app
        .inject(`/api/v1/training/exercises/${exerciseId}/hint?done=0&level=${level}`)
        .then((r) => r.json());
    // First the CCTV scan (no piece, no move), then the piece, then the move.
    const scan = await hint(1);
    expect(scan).toMatchObject({ level: 1, square: null, san: null });
    expect(scan.scan.map((l: { letter: string }) => l.letter)).toEqual([
      'Checks',
      'Captures',
      'Threats',
      'Vulnerabilities',
    ]);
    expect(await hint(2)).toEqual({ level: 2, scan: null, square: 'h5', san: null });
    expect(await hint(3)).toEqual({ level: 3, scan: null, square: 'h5', san: 'Qxf7#' });
    const next = (await app.inject('/api/v1/training/next')).json();
    expect(next.exercise.movesToFind).toBe(1);
    expect(next.dueCount).toBe(1);
    const hist = (await app.inject('/api/v1/training/history')).json();
    expect(hist.attempts).toEqual([]);
  });

  it('schedules tomorrow when solved with help or given up', async () => {
    const helped = await app.inject({
      method: 'POST',
      url: '/api/v1/training/attempts',
      payload: { exerciseId, moveUci: 'h5f7', timeMs: 4000, hints: 1 },
    });
    expect(helped.json()).toMatchObject({ grade: 'incorrect', intervalDays: 1 });
    const gaveUp = await app.inject({
      method: 'POST',
      url: '/api/v1/training/attempts',
      payload: { exerciseId, moveUci: null, timeMs: 4000, revealed: true },
    });
    expect(gaveUp.json()).toMatchObject({ grade: 'incorrect', solutionLine: ['Qxf7#'] });
    const noMove = await app.inject({
      method: 'POST',
      url: '/api/v1/training/attempts',
      payload: { exerciseId, moveUci: null, timeMs: 1 },
    });
    expect(noMove.statusCode).toBe(400);
  });

  it('lists every exercise with its record, and opens one without its solution', async () => {
    const list = async () => (await app.inject('/api/v1/training/exercises')).json();
    expect((await list()).exercises).toEqual([
      expect.objectContaining({
        id: exerciseId,
        category: 'missed_mate',
        gameName: 'Me vs rival',
        moveNumber: 3,
        sideToMove: 'white',
        attempts: 0,
        correct: 0,
        lastGrade: null,
      }),
    ]);
    await attempt('d2d3');
    await attempt('h5f7');
    expect((await list()).exercises[0]).toMatchObject({
      attempts: 2,
      correct: 1,
      lastGrade: 'best',
    });

    const one = await app.inject(`/api/v1/training/exercises/${exerciseId}`);
    expect(one.json()).toMatchObject({ id: exerciseId, fen: FEN, seenBefore: true });
    expect(one.body).not.toContain('Qxf7');
    const missing = await app.inject(
      '/api/v1/training/exercises/00000000-0000-0000-0000-00000000dead',
    );
    expect(missing.statusCode).toBe(404);
  });

  it("serves a threat exercise: the player plays the opponent's threat", async () => {
    // Black to move after the player's turn was passed: the b6 bishop takes the loose knight.
    const fen = '4k3/8/1b6/8/3N4/8/7P/7K b - - 0 1';
    const game = await db.selectFrom('games').select('id').executeTakeFirstOrThrow();
    const threat = await db
      .insertInto('exercises')
      .values({
        userId: LOCAL_USER_ID,
        gameId: game.id,
        mistakeId: null,
        ply: 6,
        kind: 'threat',
        sideToMove: 'black',
        fen,
        positionKey: fen,
        category: 'their_threat',
        prompt: 'Before you move: what is your opponent threatening? Play their move.',
        bestUci: 'b6d4',
        bestSan: 'Bxd4',
        acceptableUci: JSON.stringify(['b6d4']),
        solutionLine: JSON.stringify(['Bxd4']),
        explanation: 'Bxd4 wins your knight on d4.',
        difficulty: 1,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await db
      .insertInto('trainingCards')
      .values({ exerciseId: threat.id, userId: LOCAL_USER_ID })
      .execute();

    const one = (await app.inject(`/api/v1/training/exercises/${threat.id}`)).json();
    expect(one).toMatchObject({ kind: 'threat', sideToMove: 'black' });
    const hint = (await app.inject(`/api/v1/training/exercises/${threat.id}/hint?level=1`)).json();
    expect(hint.scan[1]).toEqual({
      letter: 'Captures',
      text: 'they have 1 capture, 1 winning material',
    });

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/training/attempts',
      payload: { exerciseId: threat.id, moveUci: 'b6d4', timeMs: 3000 },
    });
    expect(res.json()).toMatchObject({
      grade: 'best',
      yourMove: { kind: 'best', text: 'Bxd4: yes, that is their threat.' },
      exchanges: { game: null, best: { square: 'd4', piece: 'knight', side: 'lose', net: 3 } },
    });
  });

  it('rejects illegal moves and unknown exercises', async () => {
    const illegal = await attempt('h5h8');
    expect(illegal.statusCode).toBe(400);
    expect(illegal.json().error.code).toBe('ILLEGAL_MOVE');
    const unknown = await app.inject({
      method: 'POST',
      url: '/api/v1/training/attempts',
      payload: { exerciseId: '00000000-0000-0000-0000-00000000dead', moveUci: 'e2e4', timeMs: 1 },
    });
    expect(unknown.statusCode).toBe(404);
  });

  it('links Lichess puzzle themes for the most common recent mistakes', async () => {
    const empty = await app.inject({ method: 'GET', url: '/api/v1/training/lichess' });
    expect(empty.json()).toEqual({ games: 0, groups: [] });

    const game = await db.selectFrom('games').select('id').executeTakeFirstOrThrow();
    const a = await db
      .insertInto('analyses')
      .values({
        userId: LOCAL_USER_ID,
        gameId: game.id,
        status: 'done',
        limits: JSON.stringify({ depth: 18, multipv: 3 }),
        total: 6,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    const mistake = (ply: number, category: string, severity: string, evidence: object) => ({
      userId: LOCAL_USER_ID,
      gameId: game.id,
      analysisId: a.id,
      ply,
      side: 'white' as const,
      severity,
      category,
      playedUci: 'e2e4',
      playedSan: 'e4',
      bestUci: 'd2d4',
      bestSan: 'd4',
      winBefore: 50,
      winAfter: 10,
      evidence: JSON.stringify(evidence),
      explanation: 'x',
      fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      bestLine: JSON.stringify([]),
      replyLine: JSON.stringify([]),
      clockMs: null,
    });
    await db
      .insertInto('mistakes')
      .values([
        mistake(1, 'missed_tactic', 'blunder', { kind: 'missed_tactic', motif: 'fork' }),
        mistake(3, 'missed_tactic', 'mistake', { kind: 'missed_tactic', motif: 'fork' }),
        mistake(5, 'hanging_piece', 'blunder', { kind: 'hanging_piece' }),
        mistake(7, 'missed_mate', 'inaccuracy', { kind: 'missed_mate', mateIn: 1 }),
      ] as never)
      .execute();

    const res = await app.inject({ method: 'GET', url: '/api/v1/training/lichess' });
    const body = res.json();
    expect(body.games).toBe(1);
    expect(body.groups.map((g: { category: string }) => g.category)).toEqual([
      'missed_tactic',
      'hanging_piece',
    ]);
    expect(body.groups[0].count).toBe(2);
    expect(body.groups[0].themes).toEqual([
      { theme: 'fork', label: 'Fork', url: 'https://lichess.org/training/fork' },
    ]);
  });
});

describe.skipIf(!url)('analytics API (postgres)', () => {
  const db = createDb(url ?? '');
  afterAll(() => db.destroy());

  it('returns an overview that matches the response contract', async () => {
    await migrateToLatest(db as never);
    const app = await buildApp({ db });
    const res = await app.inject('/api/v1/analytics/overview');
    expect(res.statusCode).toBe(200);
    const { AnalyticsOverview } = await import('@blindspot/api-contracts');
    expect(() => AnalyticsOverview.parse(res.json())).not.toThrow();
  });

  it('returns insights that match the response contract', async () => {
    await migrateToLatest(db as never);
    const app = await buildApp({ db });
    const res = await app.inject('/api/v1/analytics/insights');
    expect(res.statusCode).toBe(200);
    const { InsightsResponse } = await import('@blindspot/api-contracts');
    const body = InsightsResponse.parse(res.json());
    expect(body.strategy.map((s) => s.structure)).toEqual(['all', 'open', 'semi_open', 'closed']);
  });
});
