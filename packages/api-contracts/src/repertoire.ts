import { z } from 'zod';

export const Color = z.enum(['white', 'black']);
export type Color = z.infer<typeof Color>;

export const RepertoireMoveDto = z.object({
  id: z.guid(),
  color: Color,
  parentKey: z.string(),
  fenBefore: z.string(),
  uci: z.string(),
  san: z.string(),
  positionKey: z.string(),
  fenAfter: z.string(),
  mover: Color,
  comment: z.string(),
});
export type RepertoireMoveDto = z.infer<typeof RepertoireMoveDto>;

export const RepertoireResponse = z.object({ moves: z.array(RepertoireMoveDto) });
export type RepertoireResponse = z.infer<typeof RepertoireResponse>;

const Comment = z.string().trim().max(2000);

export const AddRepertoireMoveRequest = z.object({
  color: Color,
  fenBefore: z.string().min(1).max(100),
  uci: z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/, 'Invalid move'),
  comment: Comment.optional(),
});
export type AddRepertoireMoveRequest = z.infer<typeof AddRepertoireMoveRequest>;

export const UpdateRepertoireMoveRequest = z.object({ comment: Comment });

export const RepertoireImportRequest = z.object({
  color: Color,
  pgn: z.string().min(1).max(1_000_000),
});
export const RepertoireImportResponse = z.object({
  added: z.number().int(),
  existing: z.number().int(),
  errors: z.array(z.string()),
});
export type RepertoireImportResponse = z.infer<typeof RepertoireImportResponse>;

export const DrillPosition = z.object({
  color: Color,
  positionKey: z.string(),
  fen: z.string(),
  /** SAN moves from the start position to here, through the repertoire. */
  line: z.array(z.string()),
  reps: z.number().int(),
});
export const DrillNextResponse = z.object({
  position: DrillPosition.nullable(),
  dueCount: z.number().int(),
  nextDueAt: z.string().nullable(),
});
export type DrillNextResponse = z.infer<typeof DrillNextResponse>;

export const DrillAttemptRequest = z.object({
  color: Color,
  positionKey: z.string().min(1),
  uci: z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/, 'Invalid move'),
  timeMs: z
    .number()
    .int()
    .min(0)
    .max(24 * 60 * 60 * 1000),
});
export type DrillAttemptRequest = z.infer<typeof DrillAttemptRequest>;

export const DrillAttemptResponse = z.object({
  correct: z.boolean(),
  playedSan: z.string(),
  expected: z.array(z.object({ san: z.string(), comment: z.string() })),
  nextDueAt: z.string(),
  intervalDays: z.number().int(),
});
export type DrillAttemptResponse = z.infer<typeof DrillAttemptResponse>;

export const DeviationKind = z.enum(['you_deviated', 'opponent_deviated', 'end_of_book']);

export const RepertoireGamesResponse = z.object({
  color: Color,
  games: z.array(
    z.object({
      gameId: z.guid(),
      opponent: z.string(),
      playedAt: z.string().nullable(),
      result: z.string(),
      score: z.number().nullable(),
      inBook: z.number().int(),
      bookLine: z.array(z.string()),
      deviation: z
        .object({
          kind: DeviationKind,
          ply: z.number().int(),
          fen: z.string(),
          played: z.string().nullable(),
          expected: z.array(z.string()),
        })
        .nullable(),
    }),
  ),
  /** Positions where opponents most often left your preparation: candidates to prepare next. */
  unfamiliar: z.array(
    z.object({
      fen: z.string(),
      line: z.array(z.string()),
      count: z.number().int(),
      replies: z.array(z.string()),
    }),
  ),
  /** Performance grouped by the first moves played inside the repertoire. */
  lines: z.array(
    z.object({
      line: z.array(z.string()),
      games: z.number().int(),
      score: z.number().nullable(),
      youDeviated: z.number().int(),
    }),
  ),
});
export type RepertoireGamesResponse = z.infer<typeof RepertoireGamesResponse>;
