import { describe, expect, it } from 'vitest';
import {
  CATEGORY_THEMES,
  checkLinePuzzle,
  lichessPractice,
  mistakeThemes,
  THEME_LABELS,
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

describe('Lichess practice from mistakes', () => {
  it('uses the evidence to pick the exact theme', () => {
    expect(mistakeThemes('missed_tactic', { motif: 'fork' })).toEqual(['fork']);
    expect(mistakeThemes('missed_tactic', { motif: null })).toEqual([
      'pin',
      'skewer',
      'discoveredAttack',
    ]);
    expect(mistakeThemes('missed_mate', { mateIn: 2 })[0]).toBe('mateIn2');
    expect(mistakeThemes('missed_mate', { mateIn: 9 })[0]).toBe('mateIn5');
    expect(mistakeThemes('endgame_technique', { theme: 'rook' })).toEqual(['rookEndgame']);
    expect(mistakeThemes('unclassified')).toEqual([]);
  });

  it('groups the most common mistakes and ranks their themes', () => {
    const groups = lichessPractice([
      { category: 'missed_tactic', evidence: { motif: 'fork' } },
      { category: 'missed_tactic', evidence: { motif: 'fork' } },
      { category: 'missed_tactic', evidence: { motif: null } },
      { category: 'hanging_piece', evidence: {} },
      { category: 'missed_threat', evidence: {} },
      { category: 'missed_threat', evidence: {} },
      { category: 'king_safety', evidence: {} },
      { category: 'unclassified', evidence: {} },
    ]);
    expect(groups.map((g) => [g.category, g.count])).toEqual([
      ['missed_tactic', 3],
      ['missed_threat', 2],
      ['hanging_piece', 1],
    ]);
    expect(groups[0]!.themes[0]).toBe('fork');
    expect(groups[0]!.themes).toHaveLength(3);
    expect(groups[1]!.themes).toEqual(['defensiveMove', 'hangingPiece']);
  });

  it('every theme it can suggest has a label', () => {
    const cats = Object.keys(CATEGORY_THEMES);
    const evidences = [{}, { motif: 'fork', motifSan: 'Nf7' }, { mateIn: 1 }, { mateIn: 5 }];
    for (const c of cats)
      for (const e of evidences)
        for (const t of mistakeThemes(c, e)) expect(THEME_LABELS[t], t).toBeDefined();
    for (const e of ['rook', 'king', 'passed_pawn'])
      for (const t of mistakeThemes('endgame_technique', { theme: e }))
        expect(THEME_LABELS[t]).toBeDefined();
  });
});
