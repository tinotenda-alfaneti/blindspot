import { describe, expect, it } from 'vitest';
import { cctvTruth, gradeCctv, IllegalCctvMove, mateThreats, type CctvAnswer } from './cctv.js';
import { fenAfterUci } from './training.js';

const play = (fen: string, ...ucis: string[]) =>
  ucis.reduce((f, u) => {
    const next = fenAfterUci(f, u);
    if (!next) throw new Error(`illegal ${u}`);
    return next;
  }, fen);

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('cctvTruth', () => {
  it('sees a newly attacked, undefended pawn', () => {
    const prev = play(START, 'e2e4', 'e7e5');
    const fen = play(prev, 'g1f3');
    const t = cctvTruth(prev, 'g1f3', fen)!;
    expect(t.lastMove.san).toBe('Nf3');
    expect(t.newlyAttacked).toEqual(['e5']);
    expect(t.threatened.map((h) => h.square)).toEqual(['e5']);
    expect(t.mateThreats).toEqual([]);
    expect(t.inCheck).toBe(false);
  });

  it('finds a mate threat with the null-move probe and ignores old attacks', () => {
    const prev = play(START, 'e2e4', 'e7e5', 'f1c4', 'b8c6');
    const fen = play(prev, 'd1h5');
    const t = cctvTruth(prev, 'd1h5', fen)!;
    expect(t.newlyAttacked).toEqual(['e5', 'h7']); // f7 was already attacked by the bishop
    expect(t.mateThreats.map((m) => m.san)).toEqual(['Qxf7#']);
  });

  it('returns null when the move does not fit', () => {
    expect(cctvTruth(START, 'e2e5', START)).toBeNull();
  });

  it('has no mate threats when the player is in check', () => {
    expect(mateThreats(play(START, 'e2e4', 'f7f6', 'd1h5'))).toEqual([]);
  });
});

describe('gradeCctv', () => {
  const prev = play(START, 'e2e4', 'e7e5', 'f1c4', 'b8c6');
  const fen = play(prev, 'd1h5');
  const truth = cctvTruth(prev, 'd1h5', fen)!;
  const key = {
    fen,
    bestUci: 'g7g6',
    acceptableUci: ['g7g6', 'd8e7', 'd8f6'],
    lines: [
      ['g7g6', 'h5f3', 'g8f6'],
      ['d8e7', 'g1f3'],
    ],
  };
  const answer: CctvAnswer = {
    observed: ['h7', 'e5'],
    threatened: ['f7'],
    mateThreat: true,
    candidates: ['g7g6', 'g8f6'],
    move: 'g7g6',
    reply: 'h5f3',
  };

  it('grades a sound routine', () => {
    const r = gradeCctv(truth, key, answer);
    expect(r).toMatchObject({
      observed: true,
      threatIdentified: true,
      candidatesRelevant: true,
      decisionReasonable: true,
      replyAnticipated: true,
      moveGrade: 'best',
      moveSan: 'g6',
    });
    expect(r.expectedReply?.san).toBe('Qf3');
  });

  it('separates a missed threat from a wrong decision', () => {
    const r = gradeCctv(truth, key, {
      ...answer,
      observed: ['e5'],
      mateThreat: false,
      threatened: [],
      candidates: ['g8f6'],
      move: 'g8f6',
      reply: null,
    });
    expect(r).toMatchObject({
      observed: false,
      threatIdentified: false,
      candidatesRelevant: false,
      decisionReasonable: false,
      replyAnticipated: null,
      moveGrade: 'incorrect',
    });
  });

  it('rejects illegal moves', () => {
    expect(() => gradeCctv(truth, key, { ...answer, move: 'e8f7' })).toThrow(IllegalCctvMove);
    expect(() => gradeCctv(truth, key, { ...answer, candidates: ['a1a8'] })).toThrow(
      IllegalCctvMove,
    );
    expect(() => gradeCctv(truth, key, { ...answer, reply: 'h5h8' })).toThrow(IllegalCctvMove);
  });
});
