import { describe, expect, it } from 'vitest';
import {
  CATEGORY_THEMES,
  lichessPractice,
  mistakeThemes,
  THEME_LABELS,
} from '../src/lichess-themes.js';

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
