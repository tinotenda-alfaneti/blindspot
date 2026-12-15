import { describe, expect, it } from 'vitest';
import { baseTimeMs, gamePhase } from '../src/phase.js';

describe('gamePhase', () => {
  it('classifies opening, middlegame and endgame', () => {
    expect(gamePhase('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toBe('opening');
    expect(gamePhase('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 20')).toBe(
      'middlegame',
    );
    expect(gamePhase('4k3/pp3r2/8/8/8/8/PP2R3/4K1N1 w - - 0 40')).toBe('endgame');
  });
});

describe('baseTimeMs', () => {
  it('parses live time controls and rejects daily ones', () => {
    expect(baseTimeMs('600+5')).toBe(600_000);
    expect(baseTimeMs('180')).toBe(180_000);
    expect(baseTimeMs('1/259200')).toBeNull();
    expect(baseTimeMs(null)).toBeNull();
  });
});
