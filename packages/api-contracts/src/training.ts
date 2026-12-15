import { z } from 'zod';
import { Side } from './games.js';

export const Grade = z.enum(['best', 'acceptable', 'incorrect']);
export type Grade = z.infer<typeof Grade>;

/** An exercise as shown before answering: no solution. */
export const ExerciseDto = z.object({
  id: z.string(),
  fen: z.string(),
  sideToMove: Side,
  prompt: z.string(),
  category: z.string(),
  difficulty: z.number().int(),
  gameId: z.string(),
  ply: z.number().int(),
  /** "White vs Black - ddmmyy". */
  gameName: z.string(),
  playedAt: z.string().nullable(),
  /** True when this exercise has been attempted before. */
  seenBefore: z.boolean(),
  /** How many of their own moves the player must find. */
  movesToFind: z.number().int().min(1),
});
export type ExerciseDto = z.infer<typeof ExerciseDto>;

export const NextExerciseResponse = z.object({
  exercise: ExerciseDto.nullable(),
  /** Exercises left in today's session (reviews + today's new ones). */
  dueCount: z.number().int(),
  nextDueAt: z.string().nullable(),
  session: z.object({
    reviews: z.number().int(),
    newLeft: z.number().int(),
    /** New exercises waiting for later days. */
    backlog: z.number().int(),
    newPerDay: z.number().int(),
    /** Most common recent mistake types, biggest first: new exercises follow this order. */
    focus: z.array(z.string()),
  }),
});
export type NextExerciseResponse = z.infer<typeof NextExerciseResponse>;

export const AttemptRequest = z.object({
  exerciseId: z.guid(),
  /** The player's first try at the first move; null when they gave up without moving. */
  moveUci: z
    .string()
    .regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/, 'Invalid UCI move')
    .nullable()
    .default(null),
  timeMs: z
    .number()
    .int()
    .min(0)
    .max(24 * 60 * 60 * 1000),
  /** Wrong moves made before solving (each was taken back). */
  retries: z.number().int().min(0).default(0),
  hints: z.number().int().min(0).default(0),
  /** The player gave up and asked for the solution. */
  revealed: z.boolean().default(false),
});
export type AttemptRequest = z.infer<typeof AttemptRequest>;

export const AttemptResponse = z.object({
  grade: Grade,
  playedSan: z.string(),
  bestSan: z.string(),
  acceptableSan: z.array(z.string()),
  solutionLine: z.array(z.string()),
  explanation: z.string(),
  /** The move actually played in the game (the original mistake). */
  gameMoveSan: z.string().nullable(),
  /** The tactic by name ("Pin", "Discovered attack"), when the board shows one. */
  tactic: z.string().nullable(),
  nextDueAt: z.string(),
  intervalDays: z.number(),
});
export type AttemptResponse = z.infer<typeof AttemptResponse>;

const Uci = z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/, 'Invalid UCI move');

/** The player's own moves so far, checked one step at a time without revealing the line. */
export const PuzzleCheckRequest = z.object({ moves: z.array(Uci).min(1).max(20) });
export type PuzzleCheckRequest = z.infer<typeof PuzzleCheckRequest>;

export const PuzzleCheckResponse = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('continue'),
    reply: z.object({ san: z.string(), uci: z.string() }),
  }),
  z.object({ status: z.literal('solved'), alternative: z.boolean() }),
  z.object({ status: z.literal('wrong') }),
]);
export type PuzzleCheckResponse = z.infer<typeof PuzzleCheckResponse>;

export const PuzzleHintResponse = z.object({ square: z.string().nullable() });
export type PuzzleHintResponse = z.infer<typeof PuzzleHintResponse>;

export const HistoryItem = z.object({
  id: z.string(),
  exerciseId: z.string(),
  category: z.string(),
  grade: Grade,
  moveSan: z.string(),
  timeMs: z.number().int(),
  attemptNumber: z.number().int(),
  createdAt: z.string(),
});
export const HistoryResponse = z.object({ attempts: z.array(HistoryItem) });
export type HistoryResponse = z.infer<typeof HistoryResponse>;

/** Lichess puzzle themes for the player's most common recent mistakes (links only). */
export const LichessPracticeResponse = z.object({
  games: z.number().int(),
  groups: z.array(
    z.object({
      category: z.string(),
      count: z.number().int(),
      themes: z.array(z.object({ theme: z.string(), label: z.string(), url: z.string() })),
    }),
  ),
});
export type LichessPracticeResponse = z.infer<typeof LichessPracticeResponse>;
