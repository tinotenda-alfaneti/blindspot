import { describe, expect, it } from 'vitest';
import { formatEval, whiteWin } from '../../src/lib/eval';

describe('eval formatting', () => {
  it('formats centipawns and mates from White POV', () => {
    expect(formatEval({ cp: 84, mate: null })).toBe('+0.8');
    expect(formatEval({ cp: -230, mate: null })).toBe('-2.3');
    expect(formatEval({ cp: null, mate: -2 })).toBe('#-2');
  });
  it('treats checkmate as decisive for the side that delivered it', () => {
    const mated = { ply: 4, depth: 0, lines: [], terminal: 'checkmate' as const };
    expect(whiteWin(mated, 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3')).toBe(
      0,
    );
  });
});
