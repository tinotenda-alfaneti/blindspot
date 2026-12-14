import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ENDGAME_DRILLS, toWhiteLine, lineWin } from '@chesslab/chess-domain';
import { UciEngine } from './uci-engine.js';

const local = fileURLToPath(
  new URL('../../../.stockfish/stockfish/stockfish-windows-x86-64-universal.exe', import.meta.url),
);
const path = process.env.STOCKFISH_PATH ?? (existsSync(local) ? local : undefined);

// Every drill's result is known in theory; check the engine agrees from the start position.
describe.skipIf(!path)('endgame drills (real Stockfish)', () => {
  const engine = new UciEngine({ path: path! });
  beforeAll(() => engine.start());
  afterAll(() => engine.quit());

  it('plays weakened moves on request, then full strength again', async () => {
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    for (const strength of [{ skill: 3 }, { elo: 1500 }, {}]) {
      const r = await engine.play(start, strength, 100);
      expect(r.bestmove).toMatch(/^[a-h][1-8][a-h][1-8]$/);
    }
    const mate = await engine.search('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 12, 1, 10_000);
    expect(mate.bestmove).toBe('a1a8');
  });

  for (const d of ENDGAME_DRILLS) {
    it(`${d.id}: ${d.goal}`, async () => {
      const r = await engine.search(d.fen, 26, 1, 30_000);
      const line = toWhiteLine(r.lines[0]!, d.side);
      const win = lineWin(line, d.side);
      if (d.goal === 'draw') expect(win, JSON.stringify(line)).toBeGreaterThan(30);
      else expect(win, JSON.stringify(line)).toBeGreaterThan(90);
    }, 40_000);
  }
});
