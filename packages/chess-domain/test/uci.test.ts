import { describe, expect, it } from 'vitest';
import { positionFromFen } from '../src/position.js';
import { parseUciMove, toUci } from '../src/uci.js';

describe('UCI helpers', () => {
  it('round-trips standard castling notation', () => {
    const pos = positionFromFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    const move = parseUciMove(pos, 'e1g1');
    expect(move).toBeDefined();
    expect(toUci(pos, move!)).toBe('e1g1');
    expect(toUci(pos, parseUciMove(pos, 'e1c1')!)).toBe('e1c1');
  });

  it('rejects illegal and malformed moves', () => {
    const pos = positionFromFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    expect(parseUciMove(pos, 'e2e5')).toBeUndefined();
    expect(parseUciMove(pos, 'zz')).toBeUndefined();
  });

  it('rejects illegal FENs', () => {
    expect(() => positionFromFen('8/8/8/8/8/8/8/8 w - - 0 1')).toThrow(/Illegal position/);
    expect(() => positionFromFen('nonsense')).toThrow(/Invalid FEN/);
  });
});
