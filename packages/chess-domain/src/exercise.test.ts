import { describe, expect, it } from 'vitest';
import { buildExercise } from './exercise.js';

const fen = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 2 3';
const L = (pv: string[], cp: number | null, mate: number | null = null) => ({ pv, cp, mate });

describe('buildExercise', () => {
  it('builds a mate exercise with the solution in SAN', () => {
    const ex = buildExercise(
      { fenBefore: fen, category: 'missed_mate', severity: 'blunder', winBefore: 100 },
      [L(['h5f7'], null, 1), L(['c4f7'], 380)],
      18,
    )!;
    expect(ex).toMatchObject({
      bestSan: 'Qxf7#',
      sideToMove: 'white',
      acceptableUci: ['h5f7'],
      difficulty: 1,
    });
    expect(ex.prompt).toMatch(/checkmate/);
  });

  it('accepts near-equal alternatives', () => {
    const ex = buildExercise(
      { fenBefore: fen, category: 'missed_tactic', severity: 'mistake', winBefore: 70 },
      [L(['c4f7'], 380), L(['h5f7'], 370), L(['d2d3'], 50)],
      18,
    )!;
    expect(ex.acceptableUci).toEqual(['c4f7', 'h5f7']);
  });

  it('keeps positional mistakes out of the exercises', () => {
    expect(
      buildExercise(
        { fenBefore: fen, category: 'unclassified', severity: 'blunder', winBefore: 70 },
        [L(['c4f7'], 380)],
        18,
      ),
    ).toBeNull();
  });

  it('skips unreliable, decided or minor cases', () => {
    const src = {
      fenBefore: fen,
      category: 'missed_tactic',
      severity: 'blunder' as const,
      winBefore: 70,
    };
    expect(buildExercise(src, [L(['c4f7'], 380)], 8)).toBeNull(); // too shallow
    expect(buildExercise({ ...src, winBefore: 5 }, [L(['c4f7'], 380)], 18)).toBeNull(); // already lost
    expect(buildExercise({ ...src, winBefore: 99 }, [L(['c4f7'], 380)], 18)).toBeNull(); // already won
    expect(buildExercise({ ...src, severity: 'inaccuracy' }, [L(['c4f7'], 380)], 18)).toBeNull();
    expect(buildExercise(src, [L(['e1e8'], 380)], 18)).toBeNull(); // illegal solution
  });
});
