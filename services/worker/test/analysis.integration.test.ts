import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { parseGame } from '@chesslab/chess-domain';
import { createDb, LOCAL_USER_ID, migrateToLatest } from '@chesslab/db';
import { analyseGame } from '../src/analysis/analyse-game.js';
import { dbAnalysisStore } from '../src/analysis/store.js';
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
