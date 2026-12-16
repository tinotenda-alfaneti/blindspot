import { describe, expect, it } from 'vitest';
import { exchangeText, lineExchange, moveVerdict, verdictText } from '../src/feedback.js';

// The white knight on d4 is attacked by the e5 pawn; Nf5 saves it.
const knight = '4k3/8/8/4p3/3N4/8/8/4K3 w - - 0 1';
// The black rook on a2 hangs to the queen on a1 (and attacks it).
const rook = '4k3/8/8/8/8/8/r7/Q3K3 w - - 0 1';
const backRank = 'r5k1/8/8/8/8/8/5PPP/6K1 w - - 0 1';

describe('lineExchange', () => {
  it('counts what the game move allowed, before the capture', () => {
    const c = lineExchange(knight, ['Ke2', 'exd4'], 'black');
    expect(c).toEqual({
      square: 'd4',
      piece: 'knight',
      side: 'lose',
      attackers: ['pawn'],
      defenders: [],
      net: 3,
      capture: 'exd4',
    });
    expect(exchangeText(c!)).toBe(
      'd4: your knight, attacked by pawn (1), defended by nothing (0). You lose 3 points.',
    );
  });

  it('counts what the best line wins', () => {
    const c = lineExchange(rook, ['Qxa2'], 'white');
    expect(c).toMatchObject({ square: 'a2', piece: 'rook', side: 'win', net: 5 });
    expect(exchangeText(c!)).toMatch(/their rook.*You win 5 points/);
  });

  it('does not count a recapture as a win', () => {
    const trade = '3qk3/8/8/3r4/8/8/8/3QK3 w - - 0 1';
    // 1. Qxd5 (takes the rook) Qxd5: Black only takes back on d5, so it is a trade, not a win.
    expect(lineExchange(trade, ['Qxd5', 'Qxd5'], 'black')).toBeNull();
  });

  it('skips captures that do not net anything', () => {
    // Rxc5 takes a knight defended by a pawn: the rook is lost for it.
    expect(lineExchange('4k3/8/1p6/2n5/8/8/8/2R1K3 w - - 0 1', ['Rxc5'], 'white')).toBeNull();
  });
});

describe('moveVerdict', () => {
  it('rates correct moves', () => {
    expect(moveVerdict(rook, 'a1a2', 'best', 'a1a2', null)?.kind).toBe('best');
    expect(moveVerdict(knight, 'd4b5', 'acceptable', 'd4f5', null)?.kind).toBe('good');
  });

  it('calls a move that leaves a piece to be taken a slip, with the count', () => {
    const v = moveVerdict(knight, 'e1e2', 'incorrect', 'd4f5', 'e1e2')!;
    expect(v).toMatchObject({
      kind: 'slip',
      gameMove: true,
      exchange: { square: 'd4', piece: 'knight', attackers: ['pawn'], net: 3 },
    });
    expect(verdictText(v, 'blunder')).toBe(
      'Ke2: a slip. It leaves your knight on d4 to be taken. The same move as in the game, a blunder.',
    );
  });

  it('calls a move that allows mate in one a slip', () => {
    const v = moveVerdict(backRank, 'g1h1', 'incorrect', 'h2h3', null)!;
    expect(v).toMatchObject({ kind: 'allows_mate', mateSan: 'Ra1#' });
    expect(verdictText(v, null)).toBe('Kh1: a slip. It allows mate in one (Ra1#).');
  });

  it('says a safe but wrong move misses the point', () => {
    // Qh8+ leaves nothing hanging, but the rook on a2 was there to take.
    const v = moveVerdict(rook, 'a1h8', 'incorrect', 'a1a2', null)!;
    expect(v.kind).toBe('misses');
  });

  it('does not blame a loss the best move cannot avoid either', () => {
    // Both knights are attacked by pawns; only one can be saved, so losing the other is no slip.
    const two = '4k3/8/8/2p1p3/1N1N4/8/8/4K3 w - - 0 1';
    expect(moveVerdict(two, 'b4a6', 'incorrect', 'd4f5', null)?.kind).not.toBe('slip');
  });
});
