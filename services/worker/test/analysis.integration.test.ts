import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { CLASSIFIER_VERSION, parseGame } from '@chesslab/chess-domain';
import { createDb, LOCAL_USER_ID, migrateToLatest } from '@chesslab/db';
import { analyseGame } from '../src/analysis/analyse-game.js';
import { dbAnalysisStore } from '../src/analysis/store.js';
import { reviewOutdated } from '../src/analysis/review.js';
import { UciEngine } from '../src/engine/uci-engine.js';

const local = fileURLToPath(
  new URL('../../../.stockfish/stockfish/stockfish-windows-x86-64-universal.exe', import.meta.url),
);
const enginePath = process.env.STOCKFISH_PATH ?? (existsSync(local) ? local : undefined);
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url || !enginePath)('analyseGame (postgres + stockfish)', () => {
  const db = createDb(url ?? '');
  const engine = new UciEngine({ path: enginePath ?? '' });
  afterAll(async () => {
    await engine.quit();
    await db.destroy();
  });

  it('analyses a whole game and records engine metadata', async () => {
    await migrateToLatest(db as never);
    await sql`truncate games cascade`.execute(db);
    const parsed = parseGame('1. f3 e5 2. g4 Qh4# 0-1');
    if (!parsed.ok) throw new Error(parsed.error);
    const g = parsed.game;
    const game = await db
      .insertInto('games')
      .values({
        userId: LOCAL_USER_ID,
        pgn: g.pgn,
        headers: '{}',
        hash: 'test',
        white: 'a',
        black: 'b',
        result: '0-1',
        source: 'other',
        playedAt: null,
        eco: null,
        opening: null,
        timeControl: null,
        playerColor: 'white',
        startFen: g.startFen,
        plies: 4,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await db
      .insertInto('positions')
      .values(g.positions.map((p) => ({ ...p, gameId: game.id })))
      .execute();
    const analysis = await db
      .insertInto('analyses')
      .values({
        userId: LOCAL_USER_ID,
        gameId: game.id,
        status: 'queued',
        limits: JSON.stringify({ depth: 12, multipv: 2 }),
        total: 5,
      })
      .returning('id')
      .executeTakeFirstOrThrow();

    await engine.start();
    await analyseGame(analysis.id, dbAnalysisStore(db), engine);

    const row = await db
      .selectFrom('analyses')
      .selectAll()
      .where('id', '=', analysis.id)
      .executeTakeFirstOrThrow();
    expect(row).toMatchObject({ status: 'done', progress: 5, engineName: 'Stockfish' });
    const evals = await db
      .selectFrom('positionEvals')
      .selectAll()
      .where('analysisId', '=', analysis.id)
      .orderBy('ply')
      .execute();
    expect(evals).toHaveLength(5);
    // After 2. g4 Black mates in one: from White's view that's mate -1.
    expect(evals[3]?.lines[0]).toMatchObject({ mate: -1, pv: ['d8h4'] });
    expect(evals[4]?.terminal).toBe('checkmate');

    // White (the player) allowed mate with 2. g4; the review stores it with an explanation.
    const mistakes = await db
      .selectFrom('mistakes')
      .selectAll()
      .where('analysisId', '=', analysis.id)
      .execute();
    expect(mistakes.map((m) => [m.ply, m.category, m.severity])).toContainEqual([
      3,
      'allowed_mate',
      'blunder',
    ]);
    expect(mistakes.find((m) => m.ply === 3)?.explanation).toContain('forced mate in one: Qh4#');

    // The blunder becomes an exercise from the position before 2. g4, due for training now.
    const ex = await db
      .selectFrom('exercises')
      .innerJoin('trainingCards', 'trainingCards.exerciseId', 'exercises.id')
      .selectAll()
      .where('exercises.gameId', '=', game.id)
      .execute();
    expect(ex).toHaveLength(1);
    expect(ex[0]).toMatchObject({ ply: 3, sideToMove: 'white', category: 'allowed_mate' });
    expect(ex[0]!.acceptableUci).not.toContain('g2g4');
    expect(ex[0]!.dueAt.getTime()).toBeLessThanOrEqual(Date.now());

    // Re-reviewing keeps the same exercise (no duplicates).
    await analyseGame(analysis.id, dbAnalysisStore(db), engine);
    expect(
      await db.selectFrom('exercises').select('id').where('gameId', '=', game.id).execute(),
    ).toEqual([{ id: ex[0]!.id }]);
  });
});

describe.skipIf(!url)('reviewOutdated (postgres, stored evals only)', () => {
  const db = createDb(url ?? '');
  afterAll(async () => {
    await db.destroy();
  });

  it('re-reviews old analyses with the current rules and retires stale exercises', async () => {
    await migrateToLatest(db as never);
    await sql`truncate games cascade`.execute(db);
    const parsed = parseGame(
      '[FEN "4k3/8/8/8/1n6/8/7P/R3K3 w - - 0 1"]\n[SetUp "1"]\n\n1. h3 Nc2+ *',
    );
    if (!parsed.ok) throw new Error(parsed.error);
    const g = parsed.game;
    const game = await db
      .insertInto('games')
      .values({
        userId: LOCAL_USER_ID,
        pgn: g.pgn,
        headers: '{}',
        hash: 'rereview',
        white: 'me',
        black: 'them',
        result: '*',
        source: 'other',
        playedAt: null,
        eco: null,
        opening: null,
        timeControl: null,
        playerColor: 'white',
        startFen: g.startFen,
        plies: 2,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await db
      .insertInto('positions')
      .values(g.positions.map((p) => ({ ...p, gameId: game.id })))
      .execute();
    const analysis = await db
      .insertInto('analyses')
      .values({
        userId: LOCAL_USER_ID,
        gameId: game.id,
        status: 'done',
        limits: JSON.stringify({ depth: 18, multipv: 1 }),
        total: 3,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    const line = (pv: string[], cp: number) => JSON.stringify([{ pv, cp, mate: null }]);
    await db
      .insertInto('positionEvals')
      .values([
        { analysisId: analysis.id, ply: 0, depth: 18, nodes: 1, lines: line(['e1d2'], 0) },
        {
          analysisId: analysis.id,
          ply: 1,
          depth: 18,
          nodes: 1,
          lines: line(['b4c2', 'e1d2', 'c2a1'], -500),
        },
        { analysisId: analysis.id, ply: 2, depth: 18, nodes: 1, lines: line(['e1d2'], -500) },
      ] as never)
      .execute();
    // An exercise left over from older rules, with no mistake behind it any more.
    const stale = await db
      .insertInto('exercises')
      .values({
        userId: LOCAL_USER_ID,
        gameId: game.id,
        mistakeId: null,
        ply: 99,
        sideToMove: 'white',
        fen: g.startFen,
        positionKey: 'stale',
        category: 'unclassified',
        prompt: 'Find the best move.',
        bestUci: 'e1d2',
        bestSan: 'Kd2',
        acceptableUci: '[]',
        solutionLine: '[]',
        explanation: 'old',
        difficulty: 3,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await db
      .insertInto('trainingCards')
      .values({ exerciseId: stale.id, userId: LOCAL_USER_ID })
      .execute();

    expect(await reviewOutdated(db)).toBe(1);

    const mistakes = await db
      .selectFrom('mistakes')
      .select(['ply', 'category'])
      .where('gameId', '=', game.id)
      .execute();
    expect(mistakes).toEqual([{ ply: 1, category: 'allowed_tactic' }]);
    const cards = await db
      .selectFrom('trainingCards')
      .innerJoin('exercises', 'exercises.id', 'trainingCards.exerciseId')
      .select(['exercises.category', 'exercises.ply'])
      .where('exercises.gameId', '=', game.id)
      .execute();
    expect(cards).toEqual([{ category: 'allowed_tactic', ply: 1 }]);
    const row = await db
      .selectFrom('analyses')
      .select('classifierVersion')
      .where('id', '=', analysis.id)
      .executeTakeFirstOrThrow();
    expect(row.classifierVersion).toBe(CLASSIFIER_VERSION);
    // Up to date now: nothing to do on the next start.
    expect(await reviewOutdated(db)).toBe(0);
  });
});
