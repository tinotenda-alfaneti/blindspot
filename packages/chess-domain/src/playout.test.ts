import { describe, expect, it } from 'vitest';
import { ENDGAME_DRILLS, gameEnd, judgePlayout } from './playout.js';
import { positionFromFen, positionKey } from './position.js';

describe('endgame drills', () => {
  it('are legal, with the player to move', () => {
    for (const d of ENDGAME_DRILLS) {
      const pos = positionFromFen(d.fen);
      expect(pos.turn, d.id).toBe(d.side);
      expect(pos.isEnd(), d.id).toBe(false);
    }
    expect(new Set(ENDGAME_DRILLS.map((d) => d.id)).size).toBe(ENDGAME_DRILLS.length);
  });
});

describe('judgePlayout', () => {
  const base = { side: 'white' as const, keys: [], playerMoves: 3, moveLimit: 30, playerWin: 100 };
  it('ends a mate drill on checkmate or stalemate', () => {
    const mated = '3k3Q/8/3K4/8/8/8/8/8 b - - 0 1';
    expect(gameEnd(mated, [])).toBe('checkmate');
    expect(judgePlayout({ ...base, goal: 'mate', fen: mated }).status).toBe('success');
    const stale = 'k7/2Q5/1K6/8/8/8/8/8 b - - 0 1';
    expect(judgePlayout({ ...base, goal: 'mate', fen: stale })).toEqual({
      status: 'fail',
      reason: 'Draw by stalemate. The win slipped away.',
    });
  });

  it('counts a safe promotion, and a drawn position as failure', () => {
    const queened = '4Q3/8/4K3/8/8/8/8/k7 b - - 0 1';
    expect(judgePlayout({ ...base, goal: 'promote', fen: queened }).status).toBe('success');
    const pawn = '4k3/8/4K3/4P3/8/8/8/8 b - - 0 1';
    expect(judgePlayout({ ...base, goal: 'promote', fen: pawn, playerWin: 50 }).status).toBe(
      'fail',
    );
    expect(judgePlayout({ ...base, goal: 'promote', fen: pawn, playerWin: 99 }).status).toBe(
      'continue',
    );
  });

  it('holds a draw by insufficient material, repetition or the move limit', () => {
    expect(
      judgePlayout({ ...base, goal: 'draw', fen: '7k/8/8/8/8/8/8/4K3 b - - 0 1' }).status,
    ).toBe('success');
    const fen = '8/8/4k3/8/8/4K3/4P3/8 b - - 0 1';
    const key = positionKey(positionFromFen(fen));
    expect(gameEnd(fen, [key, key, key])).toBe('threefold');
    expect(
      judgePlayout({ ...base, goal: 'draw', fen, playerWin: 40, playerMoves: 30 }).status,
    ).toBe('success');
    expect(judgePlayout({ ...base, goal: 'draw', fen, playerWin: 5 }).status).toBe('fail');
  });

  it('judges converting and holding game positions', () => {
    const fen = 'r5k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1';
    expect(judgePlayout({ ...base, goal: 'convert', fen, playerWin: 55 }).status).toBe('fail');
    expect(
      judgePlayout({ ...base, goal: 'convert', fen, playerWin: 90, playerMoves: 30 }).status,
    ).toBe('success');
    expect(
      judgePlayout({ ...base, goal: 'hold', fen, playerWin: 30, playerMoves: 30 }).status,
    ).toBe('success');
  });
});
