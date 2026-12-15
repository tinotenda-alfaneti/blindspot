import { z } from 'zod';

// ---- Self-review of a game before the engine ----

export const SelfReviewMarkDto = z.object({
  ply: z.number().int().min(1).max(1000),
  note: z.string().max(1000),
});
export type SelfReviewMarkDto = z.infer<typeof SelfReviewMarkDto>;

const CriticalDto = z.object({
  ply: z.number().int(),
  reasons: z.array(z.enum(['mistake', 'only_move', 'chance'])),
});
export type CriticalDto = z.infer<typeof CriticalDto>;

export const TimeUseDto = z.object({
  moves: z.number().int(),
  medianMs: z.number().nullable(),
  avgCriticalMs: z.number().nullable(),
  avgOtherMs: z.number().nullable(),
  rushedCritical: z.array(z.number().int()),
  slowEasy: z.array(z.number().int()),
  fastMistakes: z.array(z.number().int()),
});
export type TimeUseDto = z.infer<typeof TimeUseDto>;

export const SelfReviewResponse = z.object({
  gameId: z.string(),
  marks: z.array(SelfReviewMarkDto),
  submittedAt: z.string().nullable(),
  /** Comments already in the game's PGN (e.g. notes from a study). */
  pgnNotes: z.array(SelfReviewMarkDto),
  analysed: z.boolean(),
  /** Shown once the review is submitted and the game is analysed. */
  comparison: z
    .object({
      found: z.array(CriticalDto),
      missed: z.array(CriticalDto),
      extra: z.array(z.number().int()),
    })
    .nullable(),
  /** Time spent on each of the player's moves (empty without clock data). */
  moveTimes: z.array(z.object({ ply: z.number().int(), ms: z.number().int() })),
  timeUse: TimeUseDto.nullable(),
});
export type SelfReviewResponse = z.infer<typeof SelfReviewResponse>;

export const SaveSelfReviewRequest = z.object({ marks: z.array(SelfReviewMarkDto).max(100) });
export type SaveSelfReviewRequest = z.infer<typeof SaveSelfReviewRequest>;

// ---- Clock use ----

export const TimeResponse = z.object({
  /** Analysed in-scope games with clock data. */
  games: z.number().int(),
  avgCriticalMs: z.number().nullable(),
  avgOtherMs: z.number().nullable(),
  criticalMoves: z.number().int(),
  rushedCritical: z.number().int(),
  mistakes: z.number().int(),
  fastMistakes: z.number().int(),
  slowEasy: z.number().int(),
  perGame: z.array(
    z.object({
      gameId: z.string(),
      gameName: z.string(),
      avgCriticalMs: z.number().nullable(),
      avgOtherMs: z.number().nullable(),
      rushedCritical: z.number().int(),
      fastMistakes: z.number().int(),
      slowEasy: z.number().int(),
    }),
  ),
});
export type TimeResponse = z.infer<typeof TimeResponse>;
