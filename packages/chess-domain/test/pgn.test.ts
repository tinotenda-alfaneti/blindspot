import { describe, expect, it } from 'vitest';
import {
  gameNotes,
  noteForPly,
  parseGame,
  parseGames,
  splitPgn,
  type ParsedGame,
} from '../src/pgn.js';

function ok(pgn: string): ParsedGame {
  const r = parseGame(pgn);
  if (!r.ok) throw new Error(r.error);
  return r.game;
}
const ucis = (g: ParsedGame) => g.positions.slice(1).map((p) => p.moveUci);

describe('parseGame', () => {
  it('replays a simple game with headers', () => {
    const g = ok('[White "a"]\n[Black "b"]\n[Result "*"]\n\n1. e4 e5 2. Nf3 *');
    expect(g.headers.White).toBe('a');
    expect(g.positions).toHaveLength(4);
    expect(ucis(g)).toEqual(['e2e4', 'e7e5', 'g1f3']);
    expect(g.positions[3]?.moveSan).toBe('Nf3');
  });

  it('emits standard UCI for castling on both sides', () => {
    const g = ok('1. e4 e5 2. Nf3 Nc6 3. Bc4 d6 4. O-O Be6 5. d3 Qd7 6. Nc3 O-O-O *');
    expect(ucis(g)[6]).toBe('e1g1');
    expect(ucis(g)[11]).toBe('e8c8');
    expect(g.positions[7]?.fen).toContain(' b kq ');
  });

  it('handles en passant and only keys legal ep squares', () => {
    const g = ok('1. e4 a6 2. e5 d5 3. exd6 *');
    // After 1. e4 no black pawn can capture en passant: no ep square in the key.
    expect(g.positions[1]?.positionKey).toBe(
      'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -',
    );
    // After 2...d5 exd6 is legal, so d6 is part of the identity.
    expect(g.positions[4]?.positionKey.endsWith(' d6')).toBe(true);
    expect(ucis(g)[4]).toBe('e5d6');
    expect(g.positions[5]?.fen.startsWith('rnbqkbnr/1pp1pppp/p2P4/8/')).toBe(true);
  });

  it('handles promotion from a FEN start', () => {
    const g = ok('[SetUp "1"]\n[FEN "8/P6k/8/8/8/8/8/K7 w - - 0 1"]\n\n1. a8=Q *');
    expect(ucis(g)).toEqual(['a7a8q']);
    expect(g.startFen).toBe('8/P6k/8/8/8/8/8/K7 w - - 0 1');
  });

  it('detects checkmate', () => {
    const g = ok('1. f3 e5 2. g4 Qh4# 0-1');
    expect(g.finalState).toBe('checkmate');
    expect(g.positions[4]?.moveSan).toBe('Qh4#');
  });

  it('detects stalemate', () => {
    const g = ok('[SetUp "1"]\n[FEN "k7/8/8/1Q6/8/8/8/7K w - - 0 1"]\n\n1. Qb6 1/2-1/2');
    expect(g.finalState).toBe('stalemate');
  });

  it('distinguishes repeated positions only by chess-relevant state', () => {
    const g = ok('1. Nf3 Nf6 2. Ng1 Ng8 3. Nf3 Nf6 4. Ng1 Ng8 *');
    expect(g.positions[4]?.positionKey).toBe(g.positions[0]?.positionKey);
    expect(g.positions[4]?.fen).not.toBe(g.positions[0]?.fen); // move counters differ
  });

  it('reports illegal moves with move number', () => {
    const r = parseGame('1. e4 e5 2. Ke3 *');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe('Illegal move 2. Ke3');
  });

  it('reads %clk comments as milliseconds', () => {
    const g = ok('1. e4 { [%clk 0:09:58] } 1... e5 { [%clk 0:09:57.5] } *');
    expect(g.positions[1]?.clockMs).toBe(598_000);
    expect(g.positions[2]?.clockMs).toBe(597_500);
  });

  it('rejects unsupported variants', () => {
    const r = parseGame('[Variant "Atomic"]\n\n1. e4 *');
    expect(r.ok).toBe(false);
  });
});

describe('parseGames', () => {
  const two = `[Event "One"]
[Result "1-0"]

1. e4 e5 1-0

[Event "Two"]
[Result "*"]

1. e4 e5 2. Ke3 *
`;

  it('splits games and keeps each verbatim', () => {
    const parts = splitPgn(two);
    expect(parts).toHaveLength(2);
    expect(parts[0]).toBe('[Event "One"]\n[Result "1-0"]\n\n1. e4 e5 1-0');
  });

  it('returns per-game results so one bad game does not fail the import', () => {
    const results = parseGames(two);
    expect(results.map((r) => r.ok)).toEqual([true, false]);
  });
});

describe('splitPgn', () => {
  it('strips a UTF-8 byte order mark', () => {
    expect(splitPgn('﻿1. e4 *')).toEqual(['1. e4 *']);
  });
});

describe('pgnComments', () => {
  it('keeps the player’s notes and drops clock and eval commands', async () => {
    const { pgnComments } = await import('../src/pgn.js');
    const c = pgnComments(
      '[White "a"]\n[Black "b"]\n\n1. e4 { [%clk 0:10:00] } e5 { [%eval 0.2] I expected this } 2. Nf3 { Here I should have checked Bb5 } *',
    );
    expect([...c.entries()]).toEqual([
      [2, 'I expected this'],
      [3, 'Here I should have checked Bb5'],
    ]);
  });
});

describe('noteForPly', () => {
  it('joins the note before the move and on the move', () => {
    const notes = { '3': 'he hits f7', '4': 'I missed it', '9': 'later' };
    expect(noteForPly(notes, 4)).toBe('he hits f7 / I missed it');
    expect(noteForPly(notes, 10)).toBe('later');
    expect(noteForPly(notes, 7)).toBeNull();
  });

  it("falls back to the PGN's own comments when none are stored", () => {
    expect(gameNotes(null, '1. e4 { centre } e5 *')).toEqual({ '1': 'centre' });
    expect(gameNotes({ '2': 'x' }, '1. e4 { centre } e5 *')).toEqual({ '2': 'x' });
  });
});
