import { describe, expect, it } from 'vitest';
import { parseGame, type ParsedGame } from '../src/pgn.js';
import {
  detectPlayerColor,
  gameIdentity,
  gameMeta,
  gameName,
  openingName,
  parsePlayedAt,
} from '../src/meta.js';

const me = { lichessUsername: 'th3atarist', chesscomUsername: 'theAtarist263' };

function game(pgn: string): ParsedGame {
  const r = parseGame(pgn);
  if (!r.ok) throw new Error(r.error);
  return r.game;
}

const lichess = `[Event "Rated rapid game"]
[Site "https://lichess.org/abcd1234"]
[Date "2026.11.02"]
[White "Th3Atarist"]
[Black "opponent"]
[Result "0-1"]
[UTCDate "2026.11.02"]
[UTCTime "18:30:05"]
[ECO "C50"]
[Opening "Italian Game"]
[TimeControl "600+0"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 0-1`;

const chesscom = `[Event "Live Chess"]
[Site "Chess.com"]
[Date "2026.10.01"]
[White "someone"]
[Black "theAtarist263"]
[Result "1/2-1/2"]
[ECOUrl "https://www.chess.com/openings/Sicilian-Defense-Open-2...d6-3.d4"]

1. e4 c5 1/2-1/2`;

describe('gameMeta', () => {
  it('extracts Lichess metadata and the player colour case-insensitively', () => {
    const m = gameMeta(game(lichess), me);
    expect(m).toMatchObject({
      white: 'Th3Atarist',
      result: '0-1',
      source: 'lichess',
      eco: 'C50',
      opening: 'Italian Game',
      timeControl: '600+0',
      playerColor: 'white',
      plies: 5,
    });
    expect(m.playedAt?.toISOString()).toBe('2026-11-02T18:30:05.000Z');
  });

  it('extracts Chess.com metadata', () => {
    const m = gameMeta(game(chesscom), me);
    expect(m.source).toBe('chesscom');
    expect(m.playerColor).toBe('black');
    expect(m.opening).toBe('Sicilian Defense Open');
  });

  it('handles unknown players and dates', () => {
    expect(detectPlayerColor({ White: 'x', Black: 'y' }, me)).toBeNull();
    expect(parsePlayedAt({ Date: '????.??.??' })).toBeNull();
    expect(openingName({})).toBeNull();
  });
});

describe('gameIdentity', () => {
  it('ignores formatting differences but not moves', () => {
    const a = game(lichess);
    const b = game(
      lichess.replace('1. e4 e5', '1.e4   e5').replace('[Event "Rated rapid game"]\n', ''),
    );
    const c = game(lichess.replace('3. Bc4', '3. Bb5'));
    expect(gameIdentity(a)).toBe(gameIdentity(b));
    expect(gameIdentity(a)).not.toBe(gameIdentity(c));
  });
});

describe('gameName', () => {
  it('is White vs Black - ddmmyy', () => {
    expect(gameName('theAtarist263', 'Anant0138', '2026-11-18T19:05:00Z')).toBe(
      'theAtarist263 vs Anant0138 - 181126',
    );
    expect(gameName('a', 'b', new Date(Date.UTC(2027, 0, 5)))).toBe('a vs b - 050127');
    expect(gameName('a', 'b', null)).toBe('a vs b');
  });
  it('calls the player Me', () => {
    const d = '2026-11-18T19:05:00Z';
    expect(gameName('theAtarist263', 'Anant0138', d, 'white')).toBe('Me vs Anant0138 - 181126');
    expect(gameName('Marco_dv1', 'theAtarist263', d, 'black')).toBe('Marco_dv1 vs Me - 181126');
  });
});
