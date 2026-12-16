import { describe, expect, it } from 'vitest';
import { buildThreatExercise, threatScanLines, threatsIn } from '../src/threat.js';
import { checkPuzzle } from '../src/puzzle.js';
import type { ExerciseSource } from '../src/exercise.js';

// White to move; the b6 bishop attacks the loose knight on d4.
const loose = '4k3/8/1b6/8/3N4/8/7P/7K w - - 0 1';
// White to move; Black threatens Ra1 mate on the back rank.
const backRank = '1r4k1/8/8/8/8/8/5PPP/6K1 w - - 0 1';

const source = (fen: string, playedUci: string): ExerciseSource => ({
  fenBefore: fen,
  category: 'hanging_piece',
  severity: 'blunder',
  winBefore: 50,
  playedUci,
});

describe('threatsIn', () => {
  it('lists captures that win after recaptures, and mates', () => {
    expect(threatsIn('4k3/8/1b6/8/3N4/8/7P/7K b - - 0 1', 3)).toEqual([
      { uci: 'b6d4', san: 'Bxd4', gain: 3, mate: false },
    ]);
    expect(threatsIn('1r4k1/8/8/8/8/8/5PPP/6K1 b - - 0 1', 3)[0]).toMatchObject({
      san: 'Rb1#',
      mate: true,
    });
  });

  it('ignores a capture that loses the piece back', () => {
    // The knight on d4 is defended by the e3 pawn: Bxd4 exd4 is an even trade.
    expect(threatsIn('4k3/8/1b6/8/3N4/4P3/8/7K b - - 0 1', 1)).toEqual([]);
  });
});

describe('buildThreatExercise', () => {
  it('asks for the threat the played move ignored', () => {
    const d = buildThreatExercise(source(loose, 'h2h3'), 18, {
      afterLines: [{ pv: ['b6d4', 'h1g1'], cp: -300, mate: null }],
      rating: 1100,
      playedSan: 'h3',
    });
    expect(d).toMatchObject({
      fen: '4k3/8/1b6/8/3N4/8/7P/7K b - - 0 1',
      sideToMove: 'black',
      bestSan: 'Bxd4',
      solutionLine: ['Bxd4'],
      acceptableUci: ['b6d4'],
    });
    expect(d!.explanation).toBe(
      'Bxd4 wins your knight on d4, 3 points after recaptures. In the game you played h3, which did nothing about it, and they played it.',
    );
    // The player answers by playing the opponent's move.
    expect(
      checkPuzzle({ fen: d!.fen, solution: d!.solutionLine, acceptableUci: d!.acceptableUci }, [
        'b6d4',
      ]),
    ).toEqual({
      status: 'solved',
      alternative: false,
    });
  });

  it('works for a mate threat', () => {
    const e = buildThreatExercise(source(backRank, 'f2f3'), 18, {
      afterLines: [{ pv: ['b8b1'], cp: null, mate: -1 }],
      rating: 1100,
      playedSan: 'f3',
    });
    expect(e).toMatchObject({ bestSan: 'Rb1#' });
  });

  it('needs the opponent to have carried the threat out', () => {
    expect(
      buildThreatExercise(source(loose, 'h2h3'), 18, {
        afterLines: [{ pv: ['e8d7'], cp: 0, mate: null }],
        rating: 1100,
      }),
    ).toBeNull();
  });

  it('skips a threat too small for the rating', () => {
    // A pawn threat: worth drilling at 2000+ only (and even then, it must cost material).
    const pawn = '4k3/8/1b6/8/8/2P5/7P/7K w - - 0 1';
    expect(
      buildThreatExercise(source(pawn, 'h2h3'), 18, {
        afterLines: [{ pv: ['b6c5'], cp: 0, mate: null }],
        rating: 1100,
      }),
    ).toBeNull();
  });

  it('skips when the player was in check (no turn to pass)', () => {
    const check = '4k3/8/8/8/1b6/8/7P/4K3 w - - 0 1';
    expect(
      buildThreatExercise(source(check, 'e1d1'), 18, {
        afterLines: [{ pv: ['b4a5'], cp: 0, mate: null }],
      }),
    ).toBeNull();
  });
});

describe('threatScanLines', () => {
  it("counts the opponent's checks and captures", () => {
    expect(threatScanLines('4k3/8/1b6/8/3N4/8/7P/7K b - - 0 1')).toEqual([
      { letter: 'Checks', text: 'none' },
      { letter: 'Captures', text: 'they have 1 capture, 1 winning material' },
      {
        letter: 'Threats',
        text: 'which of your pieces is loose, or is your king short of squares?',
      },
    ]);
  });
});
