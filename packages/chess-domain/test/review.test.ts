import { describe, expect, it } from 'vitest';
import { parseGame } from '../src/pgn.js';
import { reviewGame, type ReviewEval } from '../src/review.js';

describe('reviewGame', () => {
  const r = parseGame('1. f3 e5 2. g4 Qh4# 0-1');
  if (!r.ok) throw new Error(r.error);
  const positions = r.game.positions;
  const evals = new Map<number, ReviewEval>([
    [0, { lines: [{ pv: ['e2e4'], cp: 30, mate: null }], terminal: null }],
    [1, { lines: [{ pv: ['e7e5'], cp: -60, mate: null }], terminal: null }],
    [2, { lines: [{ pv: ['e2e4'], cp: -50, mate: null }], terminal: null }],
    [3, { lines: [{ pv: ['d8h4'], cp: null, mate: -1 }], terminal: null }],
    [4, { lines: [], terminal: 'checkmate' }],
  ]);

  it("reviews only the player's moves", () => {
    const white = reviewGame(positions, evals, 'white');
    expect(white.map((m) => [m.ply, m.category])).toEqual([[3, 'allowed_mate']]);
    expect(white[0]?.explanation).toContain(
      'After g4, your opponent has a forced mate in one: Qh4#',
    );
    // Black's moves were all best moves.
    expect(reviewGame(positions, evals, 'black')).toEqual([]);
  });
});
