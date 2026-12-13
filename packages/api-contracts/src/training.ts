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
  opponent: z.string(),
  playedAt: z.string().nullable(),
  /** True when this exercise has been attempted before. */
  seenBefore: z.boolean(),
});
export type ExerciseDto = z.infer<typeof ExerciseDto>;

export const NextExerciseResponse = z.object({
  exercise: ExerciseDto.nullable(),
  dueCount: z.number().int(),
  nextDueAt: z.string().nullable(),
});
export type NextExerciseResponse = z.infer<typeof NextExerciseResponse>;

export const AttemptRequest = z.object({
  exerciseId: z.guid(),
  moveUci: z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/, 'Invalid UCI move'),
  timeMs: z
    .number()
    .int()
    .min(0)
    .max(24 * 60 * 60 * 1000),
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
  nextDueAt: z.string(),
  intervalDays: z.number(),
});
export type AttemptResponse = z.infer<typeof AttemptResponse>;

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
