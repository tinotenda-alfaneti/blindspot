import { describe, expect, it } from 'vitest';
import {
  compareMarks,
  criticalMoments,
  moveTimes,
  parseTimeControl,
  timeUse,
} from '../src/critical.js';
import { playerRating } from '../src/meta.js';
import type { EngineLine } from '../src/engine.js';

const cp = (v: number): EngineLine => ({ pv: [], cp: v, mate: null });

describe('criticalMoments', () => {
  it('finds mistakes, only moves and chances for the player', () => {
    const evals = new Map<number, EngineLine[]>([
      [0, [cp(20), cp(10)]],
      [1, [cp(20), cp(15)]],
      [2, [cp(30), cp(20)]],
      // White to move at ply 2 → ply 3: one move holds, the second-best loses.
      [3, [cp(30)]],
      // Black (opponent) blunders at ply 4.
      [4, [cp(600)]],
      [5, [cp(600)]],
    ]);
    const c = criticalMoments({
      evals,
      player: 'white',
      plies: 5,
      firstMover: 'white',
      mistakes: [1],
    });
    expect(c.find((m) => m.ply === 1)?.reasons).toEqual(['mistake']);
    expect(c.find((m) => m.ply === 5)?.reasons).toEqual(['chance']);
    const evals2 = new Map(evals);
    evals2.set(2, [cp(100), cp(-300)]);
    const c2 = criticalMoments({
      evals: evals2,
      player: 'white',
      plies: 5,
      firstMover: 'white',
      mistakes: [],
    });
    expect(c2.find((m) => m.ply === 3)?.reasons).toEqual(['only_move']);
  });

  it('compares the player’s marks within a move either side', () => {
    const r = compareMarks(
      [
        { ply: 11, reasons: ['mistake'] },
        { ply: 31, reasons: ['chance'] },
      ],
      [13, 20],
    );
    expect(r.found.map((m) => m.ply)).toEqual([11]);
    expect(r.missed.map((m) => m.ply)).toEqual([31]);
    expect(r.extra).toEqual([20]);
  });
});

describe('clock use', () => {
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const plies = [
    { ply: 0, fen: start, moveUci: null, clockMs: null },
    {
      ply: 1,
      fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
      moveUci: 'e2e4',
      clockMs: 598_000,
    },
    {
      ply: 2,
      fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
      moveUci: 'e7e5',
      clockMs: 600_000,
    },
    {
      ply: 3,
      fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2',
      moveUci: 'g1f3',
      clockMs: 540_000,
    },
  ];
  it('derives time per move from the clock and increment', () => {
    expect(parseTimeControl('600+5')).toEqual({ baseMs: 600_000, incMs: 5000 });
    expect(parseTimeControl('-')).toBeNull();
    const t = moveTimes(plies, '600+5');
    expect(t.get(1)).toBe(7000);
    expect(t.get(2)).toBe(5000);
    expect(t.get(3)).toBe(63_000);
  });
  it('flags rushed critical moves and fast mistakes', () => {
    const u = timeUse(plies, '600+5', 'white', [1], [1]);
    expect(u.moves).toBe(2);
    expect(u.rushedCritical).toEqual([1]);
    expect(u.fastMistakes).toEqual([1]);
    expect(u.avgCriticalMs).toBe(7000);
  });
});

describe('playerRating', () => {
  it('reads the player’s rating from the headers', () => {
    expect(playerRating({ WhiteElo: '1234', BlackElo: '?' }, 'white')).toBe(1234);
    expect(playerRating({ WhiteElo: '1234', BlackElo: '?' }, 'black')).toBeNull();
  });
});
