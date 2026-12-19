import { z } from 'zod';
import { Severity, TimeClass } from './games.js';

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
  insight: z
    .object({
      category: z.string(),
      gamesWith: z.number().int(),
      ofGames: z.number().int(),
      due: z.number().int(),
      /** The most common specific pattern within the category, with a recent example. */
      pattern: z
        .object({
          text: z.string(),
          tip: z.string(),
          count: z.number().int(),
          example: z.object({
            gameId: z.string(),
            gameName: z.string(),
            /** "18. f3" or "18… Nf6". */
            move: z.string(),
          }),
        })
        .nullable(),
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

/** A rate over all analysed games in scope, and over the last 10 of them; n = what it is out of. */
export const InsightStat = z.object({
  all: Rate,
  recent: Rate,
  n: z.number().int(),
});
export type InsightStat = z.infer<typeof InsightStat>;

export const InsightExample = z.object({
  gameId: z.string(),
  gameName: z.string(),
  /** Ply of the move; the game page opens at the position before it. */
  ply: z.number().int(),
  /** "18. f3" or "18… Nf6": the move that should have been played (or the opponent's chance). */
  move: z.string(),
});
export type InsightExample = z.infer<typeof InsightExample>;

export const TacticKindName = z.enum([
  'checkmate',
  'free_piece',
  'fork',
  'pin',
  'discovery',
  'defender',
  'trapped',
  'other',
]);
export const StructureName = z.enum(['all', 'open', 'semi_open', 'closed']);
export const EndgameKindName = z.enum(['pawn', 'rook', 'queen', 'minor', 'other']);

/** Progress → Insights: accuracy by phase, openings, tactics, strategy and endgames. */
export const InsightsResponse = z.object({
  games: z.object({ analysed: z.number().int(), recent: z.number().int() }),
  /** Accuracy (0–100) of the player's moves. */
  phases: z.object({
    overall: InsightStat,
    opening: InsightStat,
    middlegame: InsightStat,
    endgame: InsightStat,
  }),
  openings: z.object({
    accuracy: InsightStat,
    /** Mistakes and blunders in the opening phase, per game. */
    mistakesPerGame: InsightStat,
    /** Your moves per game that followed a named line (Lichess' opening list). */
    bookMoves: InsightStat,
    /** Share of games (0–1) where your move was the first out of the book. */
    leftFirst: InsightStat,
    /** Accuracy of your first move out of the book, when you left it. */
    outOfBookAccuracy: InsightStat,
    /** Recent games where that move was a mistake or blunder. */
    outOfBookMistakes: z.array(InsightExample),
    byOpening: z.array(
      z.object({
        name: z.string(),
        color: z.enum(['white', 'black']),
        games: z.number().int(),
        wins: z.number().int(),
        draws: z.number().int(),
        accuracy: Rate,
        openingAccuracy: Rate,
        /** Your book moves per game in this opening. */
        bookMoves: Rate,
        /** The named line you reached most often. */
        variation: z.string().nullable(),
      }),
    ),
  }),
  tactics: z.object({
    /** Share of your chances you played (0–1); n = chances. */
    found: z.array(
      z.object({ kind: TacticKindName, stat: InsightStat, missed: z.array(InsightExample) }),
    ),
    /** Chances your moves gave the opponent, per 10 games; n = how many. */
    allowed: z.array(
      z.object({ kind: TacticKindName, stat: InsightStat, examples: z.array(InsightExample) }),
    ),
  }),
  /** Middlegame accuracy, by centre pawn structure. */
  strategy: z.array(
    z.object({
      structure: StructureName,
      moves: z.number().int(),
      overall: InsightStat,
      /** Clearly worse, about equal, clearly better before the move. */
      defending: InsightStat,
      balanced: InsightStat,
      pressing: InsightStat,
      pawnMoves: InsightStat,
      pieceMoves: InsightStat,
    }),
  ),
  endgames: z.object({
    /** Results by your win chances when the endgame began. */
    fromPosition: z.array(
      z.object({
        from: z.enum(['better', 'equal', 'worse']),
        games: z.number().int(),
        wins: z.number().int(),
        draws: z.number().int(),
        losses: z.number().int(),
        list: z.array(z.object({ gameId: z.string(), gameName: z.string(), points: z.number() })),
      }),
    ),
    accuracy: InsightStat,
    byKind: z.array(z.object({ kind: EndgameKindName, stat: InsightStat })),
  }),
});
export type InsightsResponse = z.infer<typeof InsightsResponse>;
