import { describe, expect, it } from 'vitest';
import {
  computeOverview,
  points,
  type AGame,
  type AMistake,
  type AnalyticsInput,
} from './compute.js';

const MID = 'r1bqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 20';
const END = '4k3/pp3r2/8/8/8/8/PP2R3/4K1N1 w - - 0 40';
const now = new Date('2026-12-13T12:00:00Z');
const day = (n: number) => new Date(Date.UTC(2026, 10, n));

const game = (i: number, over: Partial<AGame> = {}): AGame => ({
  id: `g${i}`,
  date: day(i),
  result: i % 2 ? '1-0' : '0-1',
  playerColor: 'white',
  opening: i < 6 ? 'Italian Game' : 'Sicilian Defense',
  timeControl: '600+0',
  name: `me vs opp${i} - 0${i % 9}1126`,
  analysed: true,
  ...over,
});
const mistake = (gameId: string, category: string, over: Partial<AMistake> = {}): AMistake => ({
  gameId,
  ply: 41,
  category,
  severity: 'blunder',
  fenBefore: MID,
  clockMs: 300_000,
  playedSan: 'Qd5',
  bestSan: 'Nf3',
  explanation: '…',
  ...over,
});

function input(over: Partial<AnalyticsInput> = {}): AnalyticsInput {
  return {
    now,
    timeClasses: ['rapid', 'classical'],
    excludedGames: 0,
    games: Array.from({ length: 12 }, (_, i) => game(i + 1)),
    pendingAnalyses: 1,
    mistakes: [],
    playerMoves: [],
    attempts: [],
    exercises: [],
    cctv: [],
    ...over,
  };
}

describe('computeOverview', () => {
  it('buckets trends per 10 games, oldest first, with the latest bucket always full', () => {
    const o = computeOverview(
      input({
        mistakes: [
          mistake('g1', 'hanging_piece'),
          mistake('g2', 'hanging_piece'),
          mistake('g11', 'missed_threat'),
          mistake('g3', 'missed_tactic', { severity: 'inaccuracy' }),
        ],
      }),
    );
    // 12 games: the two oldest form a short bucket, the newest 10 a full one.
    expect(o.trends.map((t) => t.games)).toEqual([2, 10]);
    expect(o.trends[0]).toMatchObject({ blunders: 1, hangingPieces: 1, missedTactics: 0 });
    expect(o.trends[1]).toMatchObject({
      blunders: 0.1,
      missedThreats: 0.1,
      missedTactics: 0.1,
      hangingPieces: 0,
    });
    expect(o.mistakesByCategory[0]).toEqual({ category: 'hanging_piece', count: 2, games: 2 });
  });

  it('compares the recurring mistake rate before and after training on a category', () => {
    const o = computeOverview(
      input({
        mistakes: [
          mistake('g1', 'hanging_piece'),
          mistake('g2', 'hanging_piece'),
          mistake('g9', 'hanging_piece'),
        ],
        attempts: [
          { createdAt: day(7), grade: 'best', attemptNumber: 1, category: 'hanging_piece' },
        ],
      }),
    );
    // Games 1–6 before training (2 occurrences), games 7–12 after (1).
    expect(o.recurring).toEqual([
      expect.objectContaining({
        category: 'hanging_piece',
        before: 0.33,
        after: 0.17,
        gamesBefore: 6,
        gamesAfter: 6,
      }),
    ]);
  });

  it('separates time-pressure mistakes and endgames', () => {
    const o = computeOverview(
      input({
        mistakes: [
          mistake('g1', 'hanging_piece', { clockMs: 30_000, fenBefore: END }),
          mistake('g2', 'unclassified'),
        ],
        playerMoves: [
          { gameId: 'g1', ply: 41, fen: END, clockMs: 30_000, moveSan: 'Qd5' },
          { gameId: 'g1', ply: 39, fen: MID, clockMs: 40_000, moveSan: 'e4' },
          { gameId: 'g2', ply: 41, fen: MID, clockMs: 300_000, moveSan: 'Qd5' },
          { gameId: 'g2', ply: 43, fen: MID, clockMs: 290_000, moveSan: 'Nc3' },
        ],
      }),
    );
    expect(o.timePressure).toEqual({
      lowClockMoves: 2,
      lowClockRate: 50,
      normalMoves: 2,
      normalRate: 50,
    });
    expect(o.endgame).toEqual({ games: 1, score: 1, mistakesPerGame: 1 });
    expect(o.phases.find((p) => p.phase === 'endgame')?.mistakes).toBe(1);
  });

  it('reports first-try vs review accuracy, streaks and an insight', () => {
    const o = computeOverview(
      input({
        mistakes: ['g10', 'g11', 'g12'].map((g) => mistake(g, 'missed_threat')),
        exercises: [
          { category: 'missed_threat', due: true },
          { category: 'missed_threat', due: false },
        ],
        attempts: [
          {
            createdAt: new Date('2026-12-12T10:00:00Z'),
            grade: 'incorrect',
            attemptNumber: 1,
            category: 'missed_threat',
          },
          {
            createdAt: new Date('2026-12-13T10:00:00Z'),
            grade: 'best',
            attemptNumber: 2,
            category: 'missed_threat',
          },
        ],
      }),
    );
    expect(o.familiarity).toEqual({
      firstTry: { attempts: 1, accuracy: 0 },
      review: { attempts: 1, accuracy: 1 },
    });
    expect(o.consistency.streak).toBe(2);
    expect(o.insight).toEqual({ category: 'missed_threat', gamesWith: 3, ofGames: 10, due: 1 });
    expect(o.games).toEqual({ total: 12, analysed: 12, pendingAnalyses: 1 });
  });

  it('scores openings from the player perspective', () => {
    expect(points({ result: '0-1', playerColor: 'black' })).toBe(1);
    const o = computeOverview(input());
    expect(o.openings.map((x) => x.name)).toEqual(['Sicilian Defense', 'Italian Game']);
  });

  it('rates each CCTV step separately, skipping steps that did not apply', () => {
    const a = (over: Partial<AnalyticsInput['cctv'][number]>, d: number) => ({
      createdAt: day(d),
      observed: true,
      threatIdentified: false,
      hangingRecognised: null,
      candidatesRelevant: true,
      decisionReasonable: true,
      replyAnticipated: null,
      ...over,
    });
    const o = computeOverview(
      input({ cctv: [a({}, 1), a({ threatIdentified: true, hangingRecognised: false }, 2)] }),
    );
    const rate = Object.fromEntries(o.cctv.steps.map((s) => [s.step, [s.rate, s.n]]));
    expect(o.cctv.attempts).toBe(2);
    expect(rate.threatIdentified).toEqual([0.5, 2]);
    expect(rate.hangingRecognised).toEqual([0, 1]);
    expect(rate.replyAnticipated).toEqual([null, 0]);
    expect(rate.decisionReasonable).toEqual([1, 2]);
  });

  it('shows which piece the mistakes were made with, per move with it, and which piece was missed', () => {
    const o = computeOverview(
      input({
        mistakes: [
          mistake('g1', 'hanging_piece', { playedSan: 'Qxb7', bestSan: 'Nd5' }),
          mistake('g2', 'missed_tactic', {
            playedSan: 'Qh5',
            bestSan: 'Nxe5',
            severity: 'mistake',
          }),
          mistake('g3', 'missed_tactic', {
            playedSan: 'a3',
            bestSan: 'Bb5',
            severity: 'inaccuracy',
          }),
        ],
        playerMoves: [
          ...['Qxb7', 'Qh5', 'Qd1', 'Qe2'].map((moveSan, i) => ({
            gameId: 'g1',
            ply: 2 * i + 1,
            fen: MID,
            clockMs: null,
            moveSan,
          })),
          ...['a3', 'e4'].map((moveSan, i) => ({
            gameId: 'g2',
            ply: 2 * i + 1,
            fen: MID,
            clockMs: null,
            moveSan,
          })),
        ],
      }),
    );
    const by = Object.fromEntries(o.pieces.map((p) => [p.piece, p]));
    expect(by.queen).toEqual({
      piece: 'queen',
      moves: 4,
      mistakes: 2,
      blunders: 1,
      rate: 50,
      missed: 0,
    });
    expect(by.knight).toMatchObject({ moves: 0, mistakes: 0, rate: null, missed: 2 });
    // Inaccuracies don't count.
    expect(by.pawn).toMatchObject({ moves: 2, mistakes: 0, rate: 0 });
    expect(by.bishop!.missed).toBe(0);
    expect(o.scope).toEqual({ timeClasses: ['rapid', 'classical'], excludedGames: 0 });
  });
});
