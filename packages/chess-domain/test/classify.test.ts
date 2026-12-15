import { describe, expect, it } from 'vitest';
import {
  assessMove,
  lineMaterialSwing,
  lineWin,
  winPercentFromCp,
  type MoveContext,
} from '../src/classify.js';
import { templateExplanations } from '../src/explain.js';

const L = (pv: string[], cp: number | null, mate: number | null = null) => ({ pv, cp, mate });

function ctx(
  over: Partial<MoveContext> & Pick<MoveContext, 'fenBefore' | 'playedUci' | 'before' | 'after'>,
): MoveContext {
  return { mover: 'white', afterTerminal: null, ...over };
}

describe('win percentage', () => {
  it('is 50 at equality and symmetric', () => {
    expect(winPercentFromCp(0)).toBe(50);
    expect(winPercentFromCp(300) + winPercentFromCp(-300)).toBeCloseTo(100);
  });
  it('treats mate as decisive from the right side', () => {
    expect(lineWin(L([], null, 3), 'white')).toBe(100);
    expect(lineWin(L([], null, 3), 'black')).toBe(0);
  });
});

describe('assessMove', () => {
  it('ignores the best move and near-equal alternatives', () => {
    const before = [L(['e2e4'], 30), L(['d2d4'], 25)];
    const fenBefore = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    expect(
      assessMove(ctx({ fenBefore, playedUci: 'e2e4', before, after: [L(['e7e5'], 30)] })),
    ).toBeNull();
    expect(
      assessMove(ctx({ fenBefore, playedUci: 'd2d4', before, after: [L(['d7d5'], 25)] })),
    ).toBeNull();
  });

  it('hanging piece: moved the queen to an attacked square', () => {
    const a = assessMove(
      ctx({
        fenBefore: '4k3/8/4p3/8/8/8/8/3QK3 w - - 0 1',
        playedUci: 'd1d5',
        before: [L(['d1d7'], 900)],
        after: [L(['e6d5', 'e1e2'], -100)],
      }),
    )!;
    expect(a.severity).toBe('blunder');
    expect(a.category).toBe('hanging_piece');
    expect(a.evidence).toMatchObject({
      piece: 'queen',
      square: 'd5',
      movedPiece: true,
      replySan: 'exd5',
    });
    expect(templateExplanations.explain(a)).toContain('Qd5 put your queen on d5');
  });

  it("missed threat created by the opponent's last move", () => {
    const a = assessMove(
      ctx({
        fenBefore: '4k3/8/8/8/4p3/5N2/8/4K3 w - - 0 2',
        fenPrev: '4k3/8/8/4p3/8/5N2/8/4K3 b - - 0 1',
        prevMoveSan: 'e4',
        playedUci: 'e1e2',
        before: [L(['f3d4'], 250)],
        after: [L(['e4f3', 'e2f3'], 0)],
      }),
    )!;
    expect(a.category).toBe('missed_threat');
    expect(a.evidence).toMatchObject({
      piece: 'knight',
      square: 'f3',
      createdByLastMove: true,
      attacker: 'pawn',
    });
    expect(templateExplanations.explain(a)).toMatch(
      /^Your opponent's last move, e4, attacked your knight on f3/,
    );
  });

  it('missed mate in one', () => {
    const a = assessMove(
      ctx({
        fenBefore: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 2 3',
        playedUci: 'd2d3',
        before: [L(['h5f7'], null, 1)],
        after: [L(['g8f6'], 50)],
      }),
    )!;
    expect(a.category).toBe('missed_mate');
    expect(a.bestSan).toBe('Qxf7#');
    expect(templateExplanations.explain(a)).toContain('forced mate in one: Qxf7#');
  });

  it("allowed mate (fool's mate)", () => {
    const a = assessMove(
      ctx({
        fenBefore: 'rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2',
        playedUci: 'g2g4',
        before: [L(['e2e4'], -50)],
        after: [L(['d8h4'], null, -1)],
      }),
    )!;
    expect(a).toMatchObject({
      category: 'allowed_mate',
      severity: 'blunder',
      evidence: { mateIn: 1 },
    });
  });

  it('missed capture of a loose queen', () => {
    const a = assessMove(
      ctx({
        fenBefore: '4k3/8/8/3q4/8/2N5/8/4K3 w - - 0 1',
        playedUci: 'e1e2',
        before: [L(['c3d5'], 300)],
        after: [L(['d5c4', 'e2e1'], -600)],
      }),
    )!;
    expect(a.category).toBe('missed_capture');
    expect(a.evidence).toMatchObject({ piece: 'queen', square: 'd5', gain: 9 });
  });

  it('missed knight fork', () => {
    const a = assessMove(
      ctx({
        fenBefore: 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1',
        playedUci: 'e1e2',
        before: [L(['b5c7', 'e8d7', 'c7a8'], 300)],
        after: [L(['a8a2', 'e2e3'], -200)],
      }),
    )!;
    expect(a.category).toBe('missed_tactic');
    expect(a.evidence).toMatchObject({ motif: 'fork' });
    expect(templateExplanations.explain(a)).toContain('Nc7+ was a fork');
  });

  it('drops small drops without board evidence', () => {
    const a = assessMove(
      ctx({
        fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        playedUci: 'g1h3',
        before: [L(['e2e4'], 30)],
        after: [L(['d7d5'], -150)],
      }),
    );
    expect(a).toBeNull();
  });

  it('calls a big drop without board evidence positional', () => {
    const a = assessMove(
      ctx({
        fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        playedUci: 'g1h3',
        before: [L(['e2e4'], 30)],
        after: [L(['d7d5'], -400)],
      }),
    )!;
    expect(a).toMatchObject({ category: 'unclassified', severity: 'blunder' });
    expect(templateExplanations.explain(a)).toContain('positional blunder');
  });

  it('allowed tactic: a quiet move lets the opponent fork king and rook', () => {
    const a = assessMove(
      ctx({
        fenBefore: '4k3/8/8/8/1n6/8/7P/R3K3 w - - 0 1',
        playedUci: 'h2h3',
        before: [L(['e1d2'], 0)],
        after: [L(['b4c2', 'e1d2', 'c2a1'], -500)],
      }),
    )!;
    expect(a.category).toBe('allowed_tactic');
    expect(a.evidence).toMatchObject({ motifSan: 'Nc2+', gain: 5 });
    expect(templateExplanations.explain(a)).toContain(
      'Nc2+ gives your opponent a fork, attacking the king and a rook at once',
    );
  });

  it('missed trade: the best move was an even exchange', () => {
    const a = assessMove(
      ctx({
        fenBefore: '3r4/2k5/8/8/8/8/4K2P/3R4 w - - 0 1',
        playedUci: 'h2h3',
        before: [L(['d1d8', 'c7d8'], 300)],
        after: [L(['d8d1', 'e2d1'], -50)],
      }),
    )!;
    expect(a.category).toBe('missed_trade');
    expect(a.evidence).toMatchObject({ piece: 'rook', square: 'd8', winning: true });
    expect(templateExplanations.explain(a)).toContain('trading pieces when ahead');
  });

  it('missed tactic: a strong fork counts even before material changes hands', () => {
    const a = assessMove(
      ctx({
        fenBefore: 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1',
        playedUci: 'e1e2',
        before: [L(['b5c7'], 300)],
        after: [L(['e8d8'], -50)],
      }),
    )!;
    expect(a.category).toBe('missed_tactic');
    expect(a.evidence).toMatchObject({ motif: 'fork', motifSan: 'Nc7+' });
  });

  it('does not call an even trade a hanging piece', () => {
    const a = assessMove(
      ctx({
        fenBefore: '4k3/8/3p4/4n3/8/5N2/8/4K3 w - - 0 1',
        playedUci: 'f3e5',
        before: [L(['e1e2'], 100)],
        after: [L(['d6e5', 'e1e2'], -100)],
      }),
    );
    expect(a?.category).not.toBe('hanging_piece');
  });

  it("assesses from black's point of view", () => {
    const a = assessMove(
      ctx({
        mover: 'black',
        fenBefore: '3qk3/8/8/8/8/4P3/8/4K3 b - - 0 1',
        playedUci: 'd8d4',
        before: [L(['d8d7'], -900)],
        after: [L(['e3d4'], 0)],
      }),
    )!;
    expect(a).toMatchObject({ category: 'hanging_piece', severity: 'blunder' });
  });
});

describe('lineMaterialSwing', () => {
  it('counts a final capture only if it cannot be recaptured', () => {
    expect(
      lineMaterialSwing('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', ['b5c7', 'e8d7', 'c7a8'], 'white'),
    ).toBe(5);
    // Queen takes a pawn defended by a pawn: loses the queen on recapture.
    expect(lineMaterialSwing('4k3/8/3p4/4p3/8/8/4Q3/4K3 w - - 0 1', ['e2e5'], 'white')).toBe(-8);
  });
});

describe('findForkInLine', () => {
  it('finds a fork set up by a quiet first move (real game position)', async () => {
    const { findForkInLine } = await import('../src/classify.js');
    const fen = 'rnb1k1nr/pp1p1pbp/4p1p1/q7/2BNP3/2P5/PP3PPP/RNBQK2R w KQkq - 0 7';
    // Nb5 Nf6 Nd6+: the knight forks king e8 and bishop c8.
    const f = findForkInLine(fen, ['d4b5', 'g8f6', 'b5d6', 'e8f8', 'd6c8']);
    expect(f?.san).toBe('Nd6+');
    expect(f?.targets.sort()).toEqual(['bishop', 'king']);
  });

  // Positions below are from the player's own games that used to be "unclassified".
  it('endgame technique: a rook ending lost without dropping material, with passed pawns', () => {
    const a = assessMove(
      ctx({
        fenBefore: '6k1/6pp/2R5/4r3/p5P1/7P/5P2/6K1 w - - 0 31',
        playedUci: 'c6c1',
        before: [L(['c6a6', 'e5e1', 'g1g2', 'e1a1'], 0)],
        after: [L(['a4a3', 'c1a1', 'e5a5'], -300)],
      }),
    );
    expect(a?.category).toBe('endgame_technique');
    expect(a?.evidence).toEqual({ kind: 'endgame_technique', theme: 'passed_pawn' });
    expect(templateExplanations.explain(a!)).toMatch(/stop theirs and push yours/);
  });

  it('endgame technique: no king-activity advice while the queens are on', () => {
    const a = assessMove(
      ctx({
        fenBefore: '2k4r/pp6/2p5/P1Pqp1Qp/1P1p2n1/3P2P1/6K1/2B2R2 w - - 4 34',
        playedUci: 'g2h3',
        before: [L(['g2g1', 'a7a6'], 0)],
        after: [L(['d5e6', 'g5f5'], -250)],
      }),
    );
    expect(a?.evidence).toEqual({ kind: 'endgame_technique', theme: null });
  });

  it('king safety: pushing a pawn in front of the castled king with queens on', () => {
    const a = assessMove(
      ctx({
        mover: 'black',
        fenBefore: '1r1qr1k1/2pn1ppp/p7/N1pbP3/5PQ1/1PBP3P/P5P1/R4RK1 b - - 0 20',
        playedUci: 'g7g6',
        before: [L(['b8b6', 'e5e6'], 0)],
        after: [L(['a1e1', 'h7h6', 'a5c4'], 250)],
      }),
    );
    expect(a?.category).toBe('king_safety');
    expect(a?.evidence).toEqual({ kind: 'king_safety', reason: 'pawn_shield', square: 'g7' });
    expect(templateExplanations.explain(a!)).toMatch(/loosens the king's cover/);
  });

  it('king safety: an uncastled king is loosened by the f-pawn, not by central pawns', () => {
    const fenBefore = 'rnbqkb1r/ppp2ppp/4pn2/8/3Pp3/1PN5/P1P2PPP/R1BQKBNR w KQkq - 0 5';
    const base = { fenBefore, before: [L(['c1b2', 'b8c6'], 0)] };
    const f3 = assessMove(ctx({ ...base, playedUci: 'f2f3', after: [L(['f8b4', 'g1e2'], -250)] }));
    expect(f3?.category).toBe('king_safety');
    const a3 = assessMove(ctx({ ...base, playedUci: 'a2a3', after: [L(['b8c6', 'g1e2'], -250)] }));
    expect(a3?.category).toBe('unclassified');
  });

  it('king safety: walking the king out in the middlegame', () => {
    const a = assessMove(
      ctx({
        fenBefore: 'r1bq1rk1/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 0 13',
        playedUci: 'g1h1',
        before: [L(['c1g5', 'h7h6'], 30)],
        after: [L(['a7a6', 'a2a3'], -250)],
      }),
    );
    expect(a?.evidence).toEqual({ kind: 'king_safety', reason: 'king_walk', square: 'h1' });
  });

  it('names repeated fork targets naturally', () => {
    const text = templateExplanations.explain({
      severity: 'blunder',
      category: 'missed_tactic',
      winBefore: 60,
      winAfter: 20,
      playedSan: 'Bd4',
      bestUci: 'b6d7',
      bestSan: 'Nxd7',
      bestLine: ['Nxd7', 'Nxf3+', 'Qxf3', 'Qxd7'],
      replyLine: [],
      prevMoveSan: null,
      evidence: {
        kind: 'missed_tactic',
        motif: 'fork',
        motifSan: 'Nxd7',
        targets: ['rook', 'rook'],
        gain: 3,
      },
    });
    expect(text).toMatch(/attacking both rooks at once/);
  });
});
