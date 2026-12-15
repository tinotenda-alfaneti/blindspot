import { describe, expect, it } from 'vitest';
import { insightText, trendTakeaway } from '../../src/lib/insight';

const b = (blunders: number | null) => ({
  from: null,
  to: null,
  games: 10,
  blunders,
  missedTactics: null,
  missedThreats: null,
  hangingPieces: null,
});

describe('insight text', () => {
  it('states the evidence and what is due', () => {
    expect(
      insightText({ category: 'missed_threat', gamesWith: 6, ofGames: 10, due: 8, pattern: null }),
    ).toBe(
      'In 6 of your last 10 analysed games you missed what your opponent was threatening. 8 related exercises are due.',
    );
  });
  it('describes trends only with enough data', () => {
    expect(trendTakeaway([b(0.8)], 'blunders')).toMatch(/Needs at least two/);
    expect(trendTakeaway([b(0.8), b(0.3)], 'blunders')).toMatch(/^Down from 0.8 to 0.3/);
    expect(trendTakeaway([b(0.3), b(0.32)], 'blunders')).toMatch(/^Steady/);
  });
});
