import { describe, expect, it } from 'vitest';
import { describeMotif, fenAfter, findMotif } from '../src/motifs.js';

const motif = (fen: string, pv: string[], side: 'white' | 'black' = 'white') =>
  findMotif(fen, pv, side);

describe('findMotif', () => {
  it('fork: Nc7+ hits the king and the rook', () => {
    const h = motif('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', ['b5c7', 'e8d7', 'c7a8']);
    expect(h).toMatchObject({
      motif: 'fork',
      san: 'Nc7+',
      detail: { targets: expect.arrayContaining(['king', 'rook']) },
    });
  });

  it('pin: Bb5 pins the knight to the king, and it is won', () => {
    const h = motif('4k3/7p/2n5/8/8/8/8/4KB2 w - - 0 1', ['f1b5', 'h7h6', 'b5c6']);
    expect(h).toMatchObject({
      motif: 'pin',
      san: 'Bb5',
      detail: { piece: 'knight', behind: 'king' },
    });
    expect(describeMotif(h!)).toBe("a pin: the knight can't move without exposing the king");
  });

  it('skewer: Rh3+ drives the king off the file and wins the queen', () => {
    const h = motif('7q/8/8/7k/8/R7/8/1K6 w - - 0 1', ['a3h3', 'h5g4', 'h3h8']);
    expect(h).toMatchObject({ motif: 'skewer', detail: { piece: 'king', behind: 'queen' } });
  });

  it('discovered attack: the knight moves and the bishop hits the queen', () => {
    const h = motif('4k2q/8/8/8/3N4/8/1B6/4K3 w - - 0 1', ['d4f5']);
    expect(h).toMatchObject({
      motif: 'discovered_attack',
      detail: { piece: 'queen', mover: 'knight' },
    });
  });

  it('discovered and double check', () => {
    const fen = '4k3/8/8/8/4N3/8/4R3/K7 w - - 0 1';
    expect(motif(fen, ['e4c5'])?.motif).toBe('discovered_check');
    expect(motif(fen, ['e4f6'])?.motif).toBe('double_check');
  });

  it('back-rank and smothered mates', () => {
    expect(motif('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', ['a1a8'])?.motif).toBe('back_rank_mate');
    expect(motif('6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1', ['g5f7'])?.motif).toBe('smothered_mate');
  });

  it('removing the defender: Bxf6 takes the knight that guarded d5', () => {
    const h = motif('6k1/6p1/5n2/3b2B1/8/8/8/3R2K1 w - - 0 1', ['g5f6', 'g7f6', 'd1d5']);
    expect(h).toMatchObject({
      motif: 'removing_defender',
      detail: { piece: 'knight', behind: 'bishop' },
    });
  });

  it('overloaded: the rook cannot guard both d6 and b8', () => {
    const h = motif('1n1r3k/8/N2b4/8/8/8/8/3R3K w - - 0 1', ['d1d6', 'd8d6', 'a6b8']);
    expect(h).toMatchObject({
      motif: 'overloaded',
      detail: { piece: 'rook', targets: ['bishop', 'knight'] },
    });
  });

  it('deflection: Rb8+ drags the rook away from the bishop', () => {
    const h = motif('r5k1/5ppp/8/b7/8/8/3B4/1R4K1 w - - 0 1', ['b1b8', 'a8b8', 'd2a5']);
    expect(h).toMatchObject({ motif: 'deflection', detail: { piece: 'rook', behind: 'bishop' } });
  });

  it('attraction: Rf8+ lures the king to f8 for a knight fork', () => {
    const h = motif('6k1/6pp/1q6/4N3/8/8/8/5R1K w - - 0 1', [
      'f1f8',
      'g8f8',
      'e5d7',
      'f8e7',
      'd7b6',
    ]);
    expect(h).toMatchObject({ motif: 'attraction', detail: { piece: 'king', square: 'f8' } });
  });

  it('interference: Nc5 cuts the rook off from the knight on e5', () => {
    const h = motif('6k1/6pp/8/r3n3/8/1N6/8/4R1K1 w - - 0 1', ['b3c5', 'h7h6', 'e1e5']);
    expect(h).toMatchObject({ motif: 'interference', detail: { piece: 'rook', behind: 'knight' } });
  });

  it('clearance: Nf6+ empties h7 for the queen to mate', () => {
    const h = motif('6k1/7N/8/8/8/3Q4/8/K7 w - - 0 1', ['h7f6', 'g8h8', 'd3h7']);
    expect(h).toMatchObject({ motif: 'clearance', detail: { mover: 'queen' } });
  });

  it('trapped piece: Ra1 attacks the knight, which has no safe square', () => {
    const h = motif('4k3/8/8/R7/8/4K3/7P/7n w - - 0 1', ['a5a1', 'e8d7', 'a1h1']);
    expect(h).toMatchObject({ motif: 'trapped_piece', detail: { piece: 'knight' } });
  });

  it('promotion when nothing else fits', () => {
    expect(motif('4k3/P7/8/8/8/8/8/4K3 w - - 0 1', ['a7a8q'])?.motif).toBe('promotion');
  });

  it('names nothing for a plain capture of a loose piece', () => {
    expect(motif('4k3/8/8/8/8/8/r7/Q3K3 w - - 0 1', ['a1a2'])).toBeNull();
  });

  it('finds the fork a quiet move prepares (a real game: Be6 then dxc3)', () => {
    const fen = 'r3kbnr/pppq2pp/2n2p2/4p3/3pP1b1/1P1P1N1P/PBPNBPP1/R2QK2R b KQkq - 0 8';
    const h = findMotif(fen, ['g4e6', 'c2c3', 'd4c3', 'b2c3', 'f8b4', 'c3b2'], 'black');
    expect(h).toMatchObject({ motif: 'fork', san: 'dxc3', index: 2 });
  });

  it('real game: a knight sacrifice that only lures a pawn is a fork, not an attraction', () => {
    const fen = '2r1k2r/pb2ppbp/1pn3pn/1B6/2N1N3/1P6/P1P2PPP/R1BR2K1 w k - 2 16';
    const h = findMotif(fen, ['c4d6', 'e7d6', 'e4d6', 'e8e7', 'd6c8'], 'white');
    expect(h).toMatchObject({ motif: 'fork', san: 'Ncd6+' });
  });

  it('real game: a defender that steps onto the captured square is not deflected', () => {
    // After ...h6: Qxh6 Qc1+ Rxc1. The queen went to c1 and was taken there.
    const fen = fenAfter('r1r3k1/5R1p/2b3p1/p2p2N1/P2b3Q/1P2q3/2P3PP/R6K b - - 6 29', ['h7h6']);
    const h = findMotif(fen, ['h4h6', 'e3c1', 'a1c1'], 'white');
    expect(h?.motif).not.toBe('deflection');
  });

  it('names mates only by their pattern when asked', () => {
    const fen = '6k1/7N/8/8/8/3Q4/8/K7 w - - 0 1';
    expect(findMotif(fen, ['h7f6', 'g8h8', 'd3h7'], 'white', 10, { matesOnly: true })).toBeNull();
  });

  it('real game: stepping off a line with check to uncover an attack is a discovered attack', () => {
    const fen = fenAfter('2kr3r/ppp2p2/5npb/2q1p2p/2N1Pn2/1PB2B1P/P1P1QPP1/1R3RK1 w - - 15 18', [
      'e2e3',
    ]);
    const h = findMotif(fen, ['f4h3', 'g2h3', 'h6e3'], 'black');
    expect(h).toMatchObject({ motif: 'discovered_attack', detail: { piece: 'queen' } });
  });
});
