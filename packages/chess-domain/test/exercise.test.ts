import { describe, expect, it } from 'vitest';
import { buildExercise } from '../src/exercise.js';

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
      { fenBefore: fen, category: 'missed_threat', severity: 'mistake', winBefore: 70 },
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
    expect(buildExercise(src, [L(['c4f7'], 380), L(['d2d3'], 0)], 8)).toBeNull(); // too shallow
    expect(buildExercise({ ...src, winBefore: 5 }, [L(['c4f7'], 380)], 18)).toBeNull(); // already lost
    expect(buildExercise({ ...src, winBefore: 99 }, [L(['c4f7'], 380)], 18)).toBeNull(); // already won
    expect(buildExercise({ ...src, severity: 'inaccuracy' }, [L(['c4f7'], 380)], 18)).toBeNull();
    expect(buildExercise(src, [L(['e1e8'], 380)], 18)).toBeNull(); // illegal solution
  });

  describe('only clearly findable positions', () => {
    // White's queen on a1 can take the loose rook on a2.
    const rook = '4k3/8/8/8/8/8/r7/Q3K3 w - - 0 1';
    const src = (category: string, fenBefore = fen) => ({
      fenBefore,
      category,
      severity: 'blunder' as const,
      winBefore: 50,
    });

    it('keeps a win you can see: material in a few moves', () => {
      const ex = buildExercise(
        src('missed_capture', rook),
        [L(['a1a2'], 900), L(['e1d1'], -400)],
        18,
      );
      expect(ex?.bestSan).toBe('Qxa2');
    });

    it('drops a position with no single clear answer', () => {
      // Every engine line is about as good: there is nothing to find.
      expect(
        buildExercise(
          src('missed_threat'),
          [L(['c4f7'], 100), L(['h5f7'], 95), L(['d2d3'], 90)],
          18,
        ),
      ).toBeNull();
      // The next best rejected move is only a little worse.
      expect(
        buildExercise(src('missed_threat'), [L(['c4f7'], 200), L(['d2d3'], 100)], 18),
      ).toBeNull();
      // Only one line from the engine: no comparison, no exercise.
      expect(buildExercise(src('missed_threat'), [L(['c4f7'], 380)], 18)).toBeNull();
    });

    it('drops a "find the win" whose payoff is too deep to see', () => {
      // A quiet move the engine likes, with no material or mate in the line.
      expect(
        buildExercise(src('missed_tactic'), [L(['d2d3'], 600), L(['c4f7'], -200)], 18),
      ).toBeNull();
      // A mate in 6 with nothing to show for three moves.
      expect(
        buildExercise(src('missed_mate'), [L(['d2d3'], null, 6), L(['c4f7'], -200)], 18),
      ).toBeNull();
    });

    it('keeps a defensive exercise with one clear answer', () => {
      const ex = buildExercise(src('missed_threat'), [L(['c4f7'], 380), L(['d2d3'], -300)], 18);
      expect(ex?.bestUci).toBe('c4f7');
    });
  });
});
