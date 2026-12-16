import { describe, expect, it } from 'vitest';
import { cctvScan, cctvScanLines } from '../src/scan.js';
import { puzzleHintStep } from '../src/puzzle.js';

// The white knight on d4 is attacked by the e5 pawn.
const knight = '4k3/8/8/4p3/3N4/8/8/4K3 w - - 0 1';
// The black rook on a2 hangs to the queen on a1, and attacks it.
const rook = '4k3/8/8/8/8/8/r7/Q3K3 w - - 0 1';
const backRank = 'r5k1/8/8/8/8/8/5PPP/6K1 w - - 0 1';

describe('cctvScan', () => {
  it('finds the threat against your piece', () => {
    const s = cctvScan(knight);
    expect(s).toEqual({
      checks: 0,
      captures: 0,
      winningCaptures: 0,
      threatened: [{ role: 'knight', square: 'd4' }],
      mateThreat: false,
    });
    expect(cctvScanLines(s)).toEqual([
      { letter: 'Checks', text: 'none' },
      { letter: 'Captures', text: 'none' },
      { letter: 'Threats', text: 'your knight on d4 can be won' },
      { letter: 'Vulnerabilities', text: 'what does your move leave undefended?' },
    ]);
  });

  it('counts captures that win material', () => {
    const s = cctvScan(rook);
    expect(s).toMatchObject({ captures: 1, winningCaptures: 1 });
    expect(s.checks).toBeGreaterThan(0);
    expect(cctvScanLines(s)[1]!.text).toBe('1 capture, 1 winning material');
  });

  it('sees a mate threat', () => {
    expect(cctvScan(backRank).mateThreat).toBe(true);
    expect(cctvScanLines(cctvScan(backRank))[2]!.text).toBe('they threaten mate in one');
  });
});

describe('puzzleHintStep', () => {
  const spec = { fen: rook, solution: ['Qxa2'], acceptableUci: ['a1a2'] };

  it('gives the scan first, then the piece, then the move', () => {
    const one = puzzleHintStep(spec, 0, 1);
    expect(one).toMatchObject({ level: 1, square: null, san: null });
    expect(one.scan?.winningCaptures).toBe(1);
    expect(puzzleHintStep(spec, 0, 2)).toEqual({ level: 2, scan: null, square: 'a1', san: null });
    expect(puzzleHintStep(spec, 0, 3)).toEqual({
      level: 3,
      scan: null,
      square: 'a1',
      san: 'Qxa2',
    });
  });

  it('scans the position after the moves already found', () => {
    // After Nc7+ Kd8, the knight on c7 attacks the rook on a8.
    const fork = 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1';
    const s = { fen: fork, solution: ['Nc7+', 'Kd7', 'Nxa8'], acceptableUci: ['b5c7'] };
    expect(puzzleHintStep(s, 1, 3).san).toBe('Nxa8');
    expect(puzzleHintStep(s, 1, 1).scan?.winningCaptures).toBe(1);
  });
});
