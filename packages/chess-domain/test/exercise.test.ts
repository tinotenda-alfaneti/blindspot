import { describe, expect, it } from 'vitest';
import { buildExercise, exerciseLevel } from '../src/exercise.js';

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
    // Queen or rook can take the loose rook on a2.
    const ex = buildExercise(
      {
        fenBefore: '4k3/8/8/8/8/8/rR6/Q3K3 w - - 0 1',
        category: 'missed_capture',
        severity: 'mistake',
        winBefore: 70,
      },
      [L(['a1a2'], 900), L(['b2a2'], 880), L(['e1d1'], -400)],
      18,
    )!;
    expect(ex.acceptableUci).toEqual(['a1a2', 'b2a2']);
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
  });

  describe('something concrete at stake', () => {
    const base = { severity: 'blunder' as const, winBefore: 50 };
    // The knight on d4 is attacked by the e5 pawn.
    const knight = '4k3/8/8/4p3/3N4/8/8/4K3 w - - 0 1';
    const saveLines = [L(['d4f5'], 250), L(['e1e2'], -50)];
    const afterKingMove = [L(['e5d4', 'e2d3'], -50)];

    it('keeps "save your piece" when the played move lost it, asking only the saving move', () => {
      const ex = buildExercise(
        { ...base, fenBefore: knight, category: 'missed_threat', playedUci: 'e1e2' },
        saveLines,
        18,
        { afterLines: afterKingMove, rating: 1000 },
      );
      expect(ex).toMatchObject({ goal: 'save_material', material: 3, solutionLine: ['Nf5'] });
    });

    it('drops an exercise where best and played keep the same material', () => {
      // The engine prefers a quiet move, but nothing is won or lost either way.
      expect(
        buildExercise(
          { ...base, fenBefore: fen, category: 'missed_threat', playedUci: 'g1f3' },
          [L(['d2d3'], 380), L(['g1f3'], -300)],
          18,
          { afterLines: [L(['f8c5', 'd2d3'], -300)] },
        ),
      ).toBeNull();
    });

    it('keeps "stop the mate" when the played move allowed a short mate', () => {
      const backRank = 'r5k1/8/8/8/8/8/5PPP/6K1 w - - 0 1';
      const ex = buildExercise(
        { ...base, fenBefore: backRank, category: 'allowed_mate', playedUci: 'g1h1' },
        [L(['h2h3'], -400), L(['g1h1'], null, -1)],
        18,
        { afterLines: [L(['a8a1'], null, -1)] },
      );
      expect(ex).toMatchObject({ goal: 'stop_mate', solutionLine: ['h3'] });
    });

    it('scales the threshold with rating: a loose pawn is an exercise at 2000, not at 1000', () => {
      const pawn = '4k3/8/8/8/8/8/p7/Q3K3 w - - 0 1';
      const src = { ...base, fenBefore: pawn, category: 'missed_capture', playedUci: 'e1d2' };
      const lines = [L(['a1a2'], 900), L(['e1d2'], 100)];
      const after = { afterLines: [L(['e8d7'], 100)] };
      expect(buildExercise(src, lines, 18, { ...after, rating: 2100 })?.goal).toBe('win_material');
      expect(buildExercise(src, lines, 18, { ...after, rating: 1000 })).toBeNull();
    });

    it('sees less far ahead at lower ratings', () => {
      expect(exerciseLevel(900)).toMatchObject({ minMaterial: 3, ownMoves: 2 });
      expect(exerciseLevel(null)).toMatchObject({ minMaterial: 2, ownMoves: 3 });
      expect(exerciseLevel(2200)).toMatchObject({ minMaterial: 1, ownMoves: 4 });
    });
  });
});
