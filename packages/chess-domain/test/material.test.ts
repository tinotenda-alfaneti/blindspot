import { describe, expect, it } from 'vitest';
import { parseSquare } from 'chessops/util';
import { positionFromFen } from '../src/position.js';
import { hangingPieces, materialBalance, see } from '../src/material.js';

const board = (fen: string) => positionFromFen(fen).board;

describe('see', () => {
  it('undefended piece: wins it outright', () => {
    // Black knight on e5 undefended, attacked by white knight f3.
    expect(see(board('4k3/8/8/4n3/8/5N2/8/4K3 w - - 0 1'), parseSquare('e5'), 'white')).toBe(3);
  });

  it('defended piece of equal value: no gain', () => {
    // Knight e5 defended by pawn d6; Nxe5 dxe5 is an even trade.
    expect(see(board('4k3/8/3p4/4n3/8/5N2/8/4K3 w - - 0 1'), parseSquare('e5'), 'white')).toBe(0);
  });

  it('attacker of higher value does not capture a defended pawn', () => {
    // Pawn e5 defended by d6, only attacked by queen: capturing loses the queen, so 0.
    expect(see(board('4k3/8/3p4/4p3/8/8/4Q3/4K3 w - - 0 1'), parseSquare('e5'), 'white')).toBe(0);
  });

  it('wins a rook for a pawn when only a queen defends', () => {
    expect(see(board('4k3/8/8/3q4/4r3/3P4/8/4K3 w - - 0 1'), parseSquare('e4'), 'white')).toBe(4);
  });

  it('counts x-ray attackers behind the first capturer', () => {
    // White rooks e1+e2 vs black knight e5 defended by rook e8: RxN RxR RxR wins knight + rook - rook.
    expect(see(board('4r1k1/8/8/4n3/8/8/4R3/4R1K1 w - - 0 1'), parseSquare('e5'), 'white')).toBe(3);
  });
});

describe('hangingPieces / materialBalance', () => {
  it('finds a piece left en prise', () => {
    // White queen on d5 attacked by pawn e6.
    const h = hangingPieces(board('4k3/8/4p3/3Q4/8/8/8/4K3 b - - 0 1'), 'white');
    expect(h).toEqual([{ square: 'd5', role: 'queen', gain: 9 }]);
  });

  it('ignores safely defended pieces', () => {
    expect(hangingPieces(board('4k3/8/3p4/4n3/8/5N2/8/4K3 w - - 0 1'), 'black')).toEqual([]);
  });

  it('measures material from a side', () => {
    expect(materialBalance(board('4k3/8/8/3q4/8/8/8/4K2R w - - 0 1'), 'white')).toBe(-4);
  });
});
