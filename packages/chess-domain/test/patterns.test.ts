import { describe, expect, it } from 'vitest';
import { mistakePattern } from '../src/patterns.js';

describe('mistakePattern', () => {
  it('names the piece and how it was lost', () => {
    expect(mistakePattern('hanging_piece', { piece: 'knight', square: 'g4' })).toMatchObject({
      key: 'hanging:knight',
      text: 'left your knight where it could be taken',
    });
    expect(mistakePattern('missed_threat', { piece: 'queen', attacker: 'knight' })?.text).toBe(
      'missed that your queen was under attack',
    );
  });

  it("describes the opponent's tactic by its first move", () => {
    const knight = mistakePattern('allowed_tactic', { motifSan: null, line: ['Nfxd5', 'Qf1'] });
    expect(knight).toMatchObject({
      key: 'allowed:knight',
      text: "missed what your opponent's knight could do",
    });
    expect(knight?.tip).toMatch(/knights can jump/);
    // Checks, captures and quiet moves by the same piece are one pattern.
    expect(mistakePattern('allowed_tactic', { line: ['Nc7+'] })?.key).toBe('allowed:knight');
    expect(mistakePattern('allowed_tactic', { line: ['Qg5+'] })?.text).toBe(
      "missed what your opponent's queen could do",
    );
    expect(mistakePattern('allowed_tactic', { line: ['f3'] })?.key).toBe('allowed:pawn');
    expect(mistakePattern('allowed_tactic', { motifSan: 'Nc2+', line: ['Nc2+'] })?.key).toBe(
      'allowed:fork',
    );
  });

  it('gives a habit for every pattern, and nothing without evidence', () => {
    expect(mistakePattern('missed_tactic', { motif: 'fork' })?.tip).toMatch(/two targets/);
    expect(mistakePattern('missed_tactic', {})?.tip).toMatch(/your own checks/);
    expect(mistakePattern('hanging_piece', {})).toBeNull();
    expect(mistakePattern('unclassified')).toBeNull();
  });

  it('names the tactic when the board shows it', () => {
    expect(mistakePattern('allowed_tactic', { motif: 'pin', line: ['Bb5'] })).toMatchObject({
      key: 'allowed:pin',
      text: 'allowed a pin',
    });
    expect(mistakePattern('missed_tactic', { motif: 'deflection' })?.text).toBe(
      'missed a deflection',
    );
    expect(mistakePattern('allowed_mate', { motif: 'back_rank_mate' })?.text).toBe(
      'allowed a back-rank mate',
    );
    expect(mistakePattern('allowed_tactic', { motif: 'overloaded' })?.tip).toMatch(/two things/);
  });
});
