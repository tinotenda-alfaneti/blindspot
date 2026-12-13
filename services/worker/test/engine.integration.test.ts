import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { toWhiteLine } from '@chesslab/chess-domain';
import { EnginePool } from '../src/engine/pool.js';
import { parseEngineId, UciEngine } from '../src/engine/uci-engine.js';

const local = fileURLToPath(
  new URL('../../../.stockfish/stockfish/stockfish-windows-x86-64-universal.exe', import.meta.url),
);
const path = process.env.STOCKFISH_PATH ?? (existsSync(local) ? local : undefined);

describe('parseEngineId', () => {
  it('splits name and version', () => {
    expect(parseEngineId('Stockfish 19')).toEqual({ name: 'Stockfish', version: '19' });
    expect(parseEngineId('Stockfish dev-20261201-abc')).toEqual({
      name: 'Stockfish',
      version: 'dev-20261201-abc',
    });
  });
});

describe.skipIf(!path)('UciEngine (real Stockfish)', () => {
  const engine = new UciEngine({ path: path ?? '' });
  afterAll(() => engine.quit());

  it('identifies itself and finds mate in one from White POV', async () => {
    await engine.start();
    expect(engine.id.name).toBe('Stockfish');
    // Scholar's mate: Qxf7#.
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 2 3';
    const r = await engine.search(fen, 12, 3, 10_000);
    expect(r.bestmove).toBe('h5f7');
    expect(r.lines.length).toBe(3);
    expect(toWhiteLine(r.lines[0]!, 'white')).toMatchObject({ mate: 1, pv: ['h5f7'] });
  });

  it('reports mate against black from White POV when black is to move', async () => {
    // Black to move, a rook down: the evaluation must favour White.
    const fen = '6k1/5ppp/8/8/8/8/5PPP/3R2K1 b - - 0 1';
    const r = await engine.search(fen, 12, 1, 10_000);
    const line = toWhiteLine(r.lines[0]!, 'black');
    expect(line.mate === null ? line.cp! > 300 : line.mate > 0).toBe(true);
  });

  it('stops a long search at the timeout and still returns lines', async () => {
    const start = Date.now();
    const r = await engine.search(
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      60,
      1,
      500,
    );
    expect(r.timedOut).toBe(true);
    expect(r.lines.length).toBe(1);
    expect(Date.now() - start).toBeLessThan(5_000);
  });
});

describe.skipIf(!path)('EnginePool', () => {
  it('never hands the same engine to two holders at once', async () => {
    const pool = new EnginePool(2, { path: path ?? '' });
    const a = await pool.acquire();
    const b = await pool.acquire();
    expect(a.engine).not.toBe(b.engine);
    const third = pool.acquire();
    a.release();
    expect((await third).engine).toBe(a.engine);
    b.release();
    (await third).release();
    await pool.close();
  });
});
