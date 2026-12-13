import { describe, expect, it } from 'vitest';
import { parseGame } from './pgn.js';
import { positionFromFen, positionKey } from './position.js';
import {
  compareWithRepertoire,
  drillPositions,
  lineTo,
  parseRepertoirePgn,
  reachable,
  REPERTOIRE_START_FEN,
} from './repertoire.js';

const START_KEY = positionKey(positionFromFen(REPERTOIRE_START_FEN));

// White repertoire: 1. e4, meeting 1...e5 with 2. Nf3 and 1...c5 with 2. Nf3 (and a transposition).
const REP = `[Event "White repertoire"]

1. e4 { Control the centre and free the bishop. } e5 (1... c5 2. Nf3 { Flexible. } d6) 2. Nf3 Nc6 (2... Nf6 3. Nxe5) 3. Bc4 *

[Event "Transposition"]

1. Nf3 e5 *
`;

const positionsOf = (pgn: string) => {
  const r = parseGame(pgn);
  if (!r.ok) throw new Error(r.error);
  return r.game.positions;
};

describe('parseRepertoirePgn', () => {
  it('reads every variation once, with comments and who moves', () => {
    const { moves, errors } = parseRepertoirePgn(REP);
    expect(errors).toEqual([]);
    expect(moves.map((m) => m.san)).toEqual([
      'e4',
      'e5',
      'Nf3',
      'Nc6',
      'Bc4',
      'Nf6',
      'Nxe5',
      'c5',
      'Nf3',
      'd6',
      'Nf3',
      'e5',
    ]);
    const e4 = moves[0]!;
    expect(e4).toMatchObject({
      mover: 'white',
      comment: 'Control the centre and free the bishop.',
      uci: 'e2e4',
    });
    expect(e4.parentKey).toBe(START_KEY);
    expect(moves.find((m) => m.san === 'd6')?.mover).toBe('black');
  });

  it('reports illegal moves without dropping the rest', () => {
    const { moves, errors } = parseRepertoirePgn('1. e4 e5 2. Ke3 *');
    expect(moves.map((m) => m.san)).toEqual(['e4', 'e5']);
    expect(errors[0]).toMatch(/illegal move Ke3 after e4 e5/);
  });
});

describe('repertoire navigation', () => {
  const { moves } = parseRepertoirePgn(REP);

  it('finds the shortest line to a position, through transpositions', () => {
    const afterNc6 = moves.find((m) => m.san === 'Nc6')!.positionKey;
    expect(lineTo(moves, afterNc6, START_KEY)).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
    const nf3e5 = moves.find((m) => m.san === 'e5' && m.parentKey !== moves[0]!.positionKey)!;
    expect(lineTo(moves, nf3e5.positionKey, START_KEY)).toEqual(['Nf3', 'e5']);
    expect(lineTo(moves, 'nowhere', START_KEY)).toBeNull();
  });

  it('drills only positions where the player is to move', () => {
    const keys = drillPositions(moves, 'white');
    expect(keys).toContain(START_KEY);
    expect(keys).not.toContain(moves[0]!.positionKey); // after 1. e4 Black moves
  });
});

describe('compareWithRepertoire', () => {
  const { moves } = parseRepertoirePgn(REP);

  it('follows the book and spots where the opponent left it', () => {
    const r = compareWithRepertoire(positionsOf('1. e4 e5 2. Nf3 d6 3. d4 *'), moves, 'white');
    expect(r.bookLine).toEqual(['e4', 'e5', 'Nf3']);
    expect(r.deviation).toMatchObject({
      kind: 'opponent_deviated',
      ply: 4,
      played: 'd6',
      expected: ['Nc6', 'Nf6'],
    });
  });

  it('spots where the player left their own repertoire', () => {
    const r = compareWithRepertoire(positionsOf('1. e4 e5 2. Bc4 *'), moves, 'white');
    expect(r.deviation).toMatchObject({
      kind: 'you_deviated',
      ply: 3,
      played: 'Bc4',
      expected: ['Nf3'],
    });
  });

  it('reports the end of the book and games that never entered it', () => {
    const end = compareWithRepertoire(
      positionsOf('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 *'),
      moves,
      'white',
    );
    expect(end).toMatchObject({
      inBook: 5,
      deviation: { kind: 'end_of_book', ply: 6, played: 'Bc5' },
    });
    const none = compareWithRepertoire(positionsOf('1. d4 d5 *'), moves, 'white');
    expect(none.deviation).toMatchObject({
      kind: 'you_deviated',
      ply: 1,
      played: 'd4',
      expected: ['e4', 'Nf3'],
    });
  });
});

describe('reachable', () => {
  it('drops moves whose position cannot be reached from the start', () => {
    const { moves } = parseRepertoirePgn(REP);
    const withoutE4 = moves.filter((m) => m.san !== 'e4');
    const kept = reachable(withoutE4, START_KEY).map((m) => m.san);
    expect(kept).toEqual(['Nf3', 'e5']);
  });
});
