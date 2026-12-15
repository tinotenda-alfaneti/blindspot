import { describe, expect, it } from 'vitest';
import { pieceOfSan } from '../src/pieces.js';
import { countsForTimeClasses, timeClass } from '../src/phase.js';

describe('pieceOfSan', () => {
  it('names the moving piece', () => {
    expect(
      ['Nf3', 'Bxc4+', 'Rad1', 'Qh5#', 'Kg2', 'O-O', 'O-O-O', 'e4', 'exd5', 'e8=Q'].map(pieceOfSan),
    ).toEqual([
      'knight',
      'bishop',
      'rook',
      'queen',
      'king',
      'king',
      'king',
      'pawn',
      'pawn',
      'pawn',
    ]);
    expect(pieceOfSan('—')).toBeNull();
    expect(pieceOfSan(null)).toBeNull();
  });
});

describe('timeClass', () => {
  it('follows the Lichess estimate and spots daily games', () => {
    expect(
      ['60', '120+1', '180', '300+3', '600', '600+5', '900+10', '1800', '1/86400', '-', '?'].map(
        timeClass,
      ),
    ).toEqual([
      'bullet',
      'bullet',
      'blitz',
      'blitz',
      'rapid',
      'rapid',
      'rapid',
      'classical',
      'daily',
      'daily',
      null,
    ]);
  });
  it('keeps games with no known time control', () => {
    expect(countsForTimeClasses(null, ['rapid'])).toBe(true);
    expect(countsForTimeClasses('300+3', ['rapid'])).toBe(false);
    expect(countsForTimeClasses('900+10', ['rapid'])).toBe(true);
  });
});
