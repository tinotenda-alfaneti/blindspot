import { z } from 'zod';
import { Severity, TimeClass } from './games.js';
import { CctvStepKey } from './cctv.js';

export const CctvLetter = z.enum(['checks', 'captures', 'threats', 'vulnerabilities']);
export type CctvLetter = z.infer<typeof CctvLetter>;

const Rate = z.number().nullable();

export const TrendBucket = z.object({
  /** Dates of the first and last game in the bucket (ISO). */
  from: z.string().nullable(),
  to: z.string().nullable(),
  games: z.number().int(),
  blunders: Rate,
  missedTactics: Rate,
  missedThreats: Rate,
  hangingPieces: Rate,
});
export type TrendBucket = z.infer<typeof TrendBucket>;

export const PieceName = z.enum(['pawn', 'knight', 'bishop', 'rook', 'queen', 'king']);

export const AnalyticsOverview = z.object({
  /** Which games the numbers cover. */
  scope: z.object({
    timeClasses: z.array(TimeClass),
    /** Games left out because of their time class. */
    excludedGames: z.number().int(),
  }),
  games: z.object({
    total: z.number().int(),
    analysed: z.number().int(),
    pendingAnalyses: z.number().int(),
  }),
  training: z.object({
    exercises: z.number().int(),
    due: z.number().int(),
    attempts: z.number().int(),
    accuracy: Rate,
  }),
  /** Per 10 analysed games, oldest first. Rates are occurrences per game. */
  trends: z.array(TrendBucket),
  mistakesByCategory: z.array(
    z.object({ category: z.string(), count: z.number().int(), games: z.number().int() }),
  ),
  recurring: z.array(
    z.object({
      category: z.string(),
      trainingStarted: z.string(),
      before: Rate,
      after: Rate,
      gamesBefore: z.number().int(),
      gamesAfter: z.number().int(),
    }),
  ),
  exerciseAccuracy: z.array(
    z.object({ category: z.string(), attempts: z.number().int(), accuracy: z.number() }),
  ),
  familiarity: z.object({
    firstTry: z.object({ attempts: z.number().int(), accuracy: Rate }),
    review: z.object({ attempts: z.number().int(), accuracy: Rate }),
  }),
  openings: z.array(
    z.object({ name: z.string(), games: z.number().int(), score: z.number(), earlyMistakes: Rate }),
  ),
  /**
   * Per piece, over analysed games: how often you move it, the serious mistakes
   * made moving it (rate per 100 moves), and how often the move you missed was one of its moves.
   */
  pieces: z.array(
    z.object({
      piece: PieceName,
      moves: z.number().int(),
      mistakes: z.number().int(),
      blunders: z.number().int(),
      rate: Rate,
      missed: z.number().int(),
    }),
  ),
  phases: z.array(
    z.object({ phase: z.enum(['opening', 'middlegame', 'endgame']), mistakes: z.number().int() }),
  ),
  endgame: z.object({ games: z.number().int(), score: Rate, mistakesPerGame: Rate }),
  timePressure: z.object({
    lowClockMoves: z.number().int(),
    lowClockRate: Rate,
    normalMoves: z.number().int(),
    normalRate: Rate,
  }),
  consistency: z.object({
    days: z.array(z.object({ date: z.string(), attempts: z.number().int() })),
    streak: z.number().int(),
  }),
  /** Chess CCTV: how often each step of the routine was right, over the recent attempts. */
  cctv: z.object({
    attempts: z.number().int(),
    window: z.number().int(),
    steps: z.array(z.object({ step: CctvStepKey, rate: Rate, n: z.number().int() })),
    /** Average time for a full run over the recent attempts (ms). */
    avgTimeMs: z.number().nullable(),
  }),
  /**
   * In your games: mistakes and blunders per game by the CCTV step that was skipped, over the
   * last 10 analysed games and the 10 before them. Shows whether the habit is holding.
   */
  cctvInGames: z.array(
    z.object({
      letter: CctvLetter,
      recent: Rate,
      previous: Rate,
      total: z.number().int(),
    }),
  ),
  /** Your newest game in scope, for the play-one, review-one habit. */
  lastGame: z
    .object({
      gameId: z.string(),
      gameName: z.string(),
      result: z.string(),
      analysed: z.boolean(),
      letters: z.record(CctvLetter, z.number().int()),
      /** Mistakes and blunders with no CCTV letter (endgame technique, plans). */
      other: z.number().int(),
    })
    .nullable(),
  insight: z
    .object({
      category: z.string(),
      gamesWith: z.number().int(),
      ofGames: z.number().int(),
      due: z.number().int(),
    })
    .nullable(),
  recentMistakes: z.array(
    z.object({
      gameId: z.string(),
      ply: z.number().int(),
      category: z.string(),
      severity: Severity,
      playedSan: z.string(),
      explanation: z.string(),
      gameName: z.string(),
      playedAt: z.string().nullable(),
    }),
  ),
});
export type AnalyticsOverview = z.infer<typeof AnalyticsOverview>;
