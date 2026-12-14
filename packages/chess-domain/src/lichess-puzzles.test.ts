import { describe, expect, it } from 'vitest';
import {
  checkLinePuzzle,
  focusThemes,
  linePuzzleHint,
  parsePuzzleCsvLine,
  puzzleRatingUpdate,
  puzzleReviewInterval,
  puzzleStart,
  uciLineToSan,
} from './lichess-puzzles.js';

const LINE =
  '00sHx,q3k1nr/1pp1nQpp/3p4/1P2p3/4P3/B1PP1b2/B5PP/5K2 b k - 0 17,e8d7 a2e6 d7d8 f7f8,1760,80,83,72,mate mateIn2 middlegame short,https://lichess.org/yyznGmXs/black#34,Italian_Game Italian_Game_Classical_Variation';

describe('Lichess puzzles', () => {
  const row = parsePuzzleCsvLine(LINE)!;

  it('parses a CSV line and skips the header', () => {
    expect(
      parsePuzzleCsvLine(
        'PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags',
      ),
    ).toBeNull();
    expect(row.id).toBe('00sHx');
    expect(row.moves).toEqual(['e8d7', 'a2e6', 'd7d8', 'f7f8']);
    expect(row.rating).toBe(1760);
    expect(row.themes).toContain('mateIn2');
    expect(row.openingTags).toHaveLength(2);
  });

  it('starts after the opponent move and checks each step', () => {
    const s = puzzleStart(row.fen, row.moves);
    expect(s.lastMove).toBe('e8d7');
    expect(s.side).toBe('white');
    expect(uciLineToSan(s.fen, s.solution)).toEqual(['Be6+', 'Kd8', 'Qf8#']);
    expect(checkLinePuzzle(s.fen, s.solution, ['a2e6'])).toEqual({
      status: 'continue',
      reply: { uci: 'd7d8', san: 'Kd8' },
    });
    expect(checkLinePuzzle(s.fen, s.solution, ['a2e6', 'f7f8'])).toEqual({
      status: 'solved',
      alternative: false,
    });
    expect(checkLinePuzzle(s.fen, s.solution, ['f7g7']).status).toBe('wrong');
    expect(checkLinePuzzle(s.fen, s.solution, ['a1a8']).status).toBe('illegal');
    expect(linePuzzleHint(s.solution, 1)).toBe('f7');
  });

  it('maps weak categories to themes, most frequent first', () => {
    const t = focusThemes({ missed_mate: 1, allowed_tactic: 5, unclassified: 9 });
    expect(t[0]).toBe('fork');
    expect(t).toContain('mateIn1');
    expect(new Set(t).size).toBe(t.length);
  });

  it('rates and schedules puzzles', () => {
    expect(puzzleRatingUpdate(1000, 1000, true, 0)).toBe(1020);
    expect(puzzleRatingUpdate(1000, 1000, false, 100)).toBe(992);
    expect(puzzleReviewInterval(null, false)).toBe(1);
    expect(puzzleReviewInterval(1, true)).toBe(3);
    expect(puzzleReviewInterval(21, true)).toBeNull();
    expect(puzzleReviewInterval(null, true)).toBeNull();
  });
});
