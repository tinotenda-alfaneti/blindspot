import { describe, expect, it } from 'vitest';
import { buildOpeningBook, followBook } from '../src/opening-book.js';
import { gameInsights } from '../src/insights.js';
import { parseGame } from '../src/pgn.js';

const TSV = [
  'eco\tname\tpgn',
  'C50\tItalian Game\t1. e4 e5 2. Nf3 Nc6 3. Bc4',
  'C55\tItalian Game: Two Knights Defense\t1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6',
  "C44\tKing's Pawn Game: Tayler Opening\t1. e4 e5 2. Nf3 Nc6 3. Be2",
  'X00\tBroken line\t1. e4 Zz9',
].join('\n');

const keysOf = (pgn: string) => {
  const r = parseGame(pgn);
  if (!r.ok) throw new Error('bad pgn');
  return r.game.positions.map((p) => p.positionKey);
};

describe('opening book', () => {
  const book = buildOpeningBook(TSV);

  it('collects every position on the named lines and names their ends', () => {
    // start + e4, e5, Nf3, Nc6, Bc4, Nf6, Be2 (the broken line adds nothing new)
    expect(book.positions.size).toBe(8);
    expect([...book.names.values()]).toEqual([
      'Italian Game',
      'Italian Game: Two Knights Defense',
      "King's Pawn Game: Tayler Opening",
    ]);
  });

  it('counts the player’s book moves and who left the book first', () => {
    const keys = keysOf('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 *');
    expect(followBook(book, keys, 'white')).toEqual({
      playerMoves: 3,
      leftPly: 6,
      leftBy: 'black',
      variation: 'Italian Game',
    });
    expect(followBook(book, keys, 'black')).toMatchObject({ playerMoves: 2, leftBy: 'black' });
  });

  it('stops at the first position off every named line', () => {
    // Reaching the Italian by another move order still leaves the book on the way.
    const keys = keysOf('1. Nf3 Nc6 2. e4 e5 3. Bc4 *');
    expect(followBook(book, keys, 'white')).toMatchObject({ leftPly: 1, playerMoves: 0 });
    const t = keysOf('1. e4 Nc6 2. Nf3 e5 3. Bc4 *');
    expect(followBook(book, t, 'white')).toMatchObject({ leftPly: 2, leftBy: 'black' });
  });

  it('ignores games from a set-up position, and reports the move that left the book', () => {
    expect(
      followBook(
        book,
        keysOf('[SetUp "1"]\n[FEN "8/8/4k3/8/8/4K3/4P3/8 w - - 0 1"]\n\n1. Kd3 *'),
        'white',
      ),
    ).toBeNull();

    const r = parseGame('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 *');
    if (!r.ok) throw new Error('bad pgn');
    const g = gameInsights({
      player: 'white',
      positions: r.game.positions.map((p, ply) => ({
        ply,
        fen: p.fen,
        moveUci: p.moveUci ?? null,
        moveSan: p.moveSan ?? null,
        positionKey: p.positionKey,
      })),
      evals: new Map(),
      book,
    });
    expect(g.book).toEqual({
      playerMoves: 3,
      leftPly: 7,
      leftBy: 'white',
      variation: 'Italian Game: Two Knights Defense',
      leftSan: 'Ng5',
    });
  });
});
