import { describe, expect, it } from 'vitest';
import { cctvFacts, cctvLetter, gradeCctv, IllegalCctvMove, vulnerabilitiesAfter } from './cctv.js';

// White: Ka1, Rd1. Black: Ka8, knight g1. Rd8+ is the only check; Rxg1 wins a free knight.
const ROOK = 'k7/8/8/8/8/8/8/K2R2n1 w - - 0 1';

describe('cctvFacts', () => {
  it('lists every check and every capture with its verdict', () => {
    const f = cctvFacts(ROOK);
    expect(f.checks.map((m) => m.san)).toEqual(['Rd8+']);
    expect(f.captures).toEqual([
      { uci: 'd1g1', san: 'Rxg1', role: 'knight', gain: 3, verdict: 'wins' },
    ]);
  });

  it('calls a capture that can be recaptured for more a losing one', () => {
    // Rxd5 is met by cxd5: a rook for a pawn.
    const f = cctvFacts('k7/8/2p5/3p4/8/8/8/K2R4 w - - 0 1');
    expect(f.captures[0]).toMatchObject({ san: 'Rxd5', gain: -4, verdict: 'loses' });
  });

  it('finds quiet moves that threaten material', () => {
    // Rb1-d1 or Rb5 would attack the loose rook on d5.
    const f = cctvFacts('k7/8/8/3r4/8/8/8/KR6 w - - 0 1');
    const sans = f.threats.map((t) => t.san);
    expect(sans).toContain('Rd1');
    expect(sans).toContain('Rb5');
    expect(f.threats.find((t) => t.san === 'Rd1')).toMatchObject({
      kind: 'material',
      target: 'rook',
      square: 'd5',
      gain: 5,
    });
  });

  it('finds quiet moves that threaten mate', () => {
    // Kb6 boxes the king in: any rook move along the h-file threatens Rh8#.
    const f = cctvFacts('k7/8/1K6/8/8/8/8/7R w - - 0 1');
    expect(f.checks.map((m) => m.san)).toContain('Rh8#');
    expect(f.threats.find((t) => t.san === 'Rh7')).toMatchObject({ kind: 'mate' });
  });
});

describe('vulnerabilitiesAfter', () => {
  // White: Ka1, Rd1. Black: Ka8, bishop b6 (which covers d4).
  const FEN = 'k7/8/1b6/8/8/8/8/K2R4 w - - 0 1';

  it('flags a piece put where it can be won', () => {
    const v = vulnerabilitiesAfter(FEN, 'd1d4')!;
    expect(v.safe).toBe(false);
    expect(v.hanging).toEqual([{ square: 'd4', role: 'rook', gain: 5 }]);
  });

  it('passes a safe move, listing their checks to look at', () => {
    const v = vulnerabilitiesAfter(FEN, 'd1d2')!;
    expect(v.safe).toBe(true);
    expect(v.checks.map((m) => m.san)).toContain('Bd4+');
  });

  it('treats a capture that is recaptured evenly as a trade, not a loss', () => {
    const v = vulnerabilitiesAfter('k7/8/2p5/3r4/8/8/8/K2R4 w - - 0 1', 'd1d5')!;
    expect(v.hanging).toEqual([]);
    expect(v.safe).toBe(true);
  });

  it('flags allowing mate in one', () => {
    // Moving the rook off the back rank lets ...Re1#.
    const v = vulnerabilitiesAfter('4r1k1/8/8/8/8/8/5PPP/3R2K1 w - - 0 1', 'd1d2')!;
    expect(v.mates.map((m) => m.san)).toEqual(['Re1#']);
    expect(v.safe).toBe(false);
  });
});

describe('gradeCctv', () => {
  const facts = cctvFacts(ROOK);

  it('passes a complete, correct run', () => {
    const g = gradeCctv(ROOK, facts, {
      checks: ['d1d8'],
      captures: ['d1g1'],
      threats: [],
      move: 'd1g1',
      claimsSafe: true,
      vulnerable: [],
    });
    expect([g.checks.ok, g.captures.ok, g.threats.ok, g.safeMove, g.vulnAware]).toEqual([
      true,
      true,
      true,
      true,
      true,
    ]);
    expect(g.moveSan).toBe('Rxg1');
  });

  it('shows what was missed and what was listed wrongly', () => {
    const g = gradeCctv(ROOK, facts, {
      checks: [],
      captures: ['d1g1', 'd1d8'],
      threats: [],
      move: 'd1g1',
      claimsSafe: false,
      vulnerable: [],
    });
    expect(g.checks).toMatchObject({ ok: false, missed: ['d1d8'] });
    expect(g.captures).toMatchObject({ ok: false, wrong: ['d1d8'] });
    // The move was safe but the player thought it wasn't.
    expect(g.vulnAware).toBe(false);
  });

  it('rejects illegal moves', () => {
    expect(() =>
      gradeCctv(ROOK, facts, {
        checks: ['a1a5'],
        captures: [],
        threats: [],
        move: 'd1g1',
        claimsSafe: true,
        vulnerable: [],
      }),
    ).toThrow(IllegalCctvMove);
  });
});

describe('cctvLetter', () => {
  it('maps mistakes to the step that was skipped', () => {
    expect(cctvLetter('missed_tactic', 'Ncd6+')).toBe('checks');
    expect(cctvLetter('missed_tactic', 'Bxf7')).toBe('captures');
    expect(cctvLetter('missed_tactic', 'Nd5')).toBe('threats');
    expect(cctvLetter('missed_capture', 'Qxb7')).toBe('captures');
    expect(cctvLetter('hanging_piece', 'Nf3')).toBe('vulnerabilities');
    expect(cctvLetter('allowed_tactic', 'h3')).toBe('vulnerabilities');
    expect(cctvLetter('endgame_technique', 'Kd4')).toBeNull();
    expect(cctvLetter('unclassified', 'a3')).toBeNull();
  });
});
