import { z } from 'zod';

const Square = z.string().regex(/^[a-h][1-8]$/, 'Invalid square');
const Uci = z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/, 'Invalid move');

export const SanMoveDto = z.object({ uci: z.string(), san: z.string() });
export type SanMoveDto = z.infer<typeof SanMoveDto>;

export const CctvPosition = z.object({
  exerciseId: z.guid(),
  fen: z.string(),
  /** Position before the opponent's last move, so the board can replay it. */
  prevFen: z.string(),
  lastMove: SanMoveDto,
  sideToMove: z.enum(['white', 'black']),
  gameName: z.string(),
  playedAt: z.string().nullable(),
  gameId: z.guid(),
  ply: z.number().int(),
  attemptsBefore: z.number().int(),
});
export type CctvPosition = z.infer<typeof CctvPosition>;

export const CctvNextResponse = z.object({ position: CctvPosition.nullable() });
export type CctvNextResponse = z.infer<typeof CctvNextResponse>;

export const CctvAttemptRequest = z.object({
  exerciseId: z.guid(),
  observed: z.array(Square).max(32),
  threatened: z.array(Square).max(32),
  mateThreat: z.boolean(),
  candidates: z.array(Uci).min(1).max(3),
  move: Uci,
  reply: Uci.nullable(),
  timeMs: z
    .number()
    .int()
    .min(0)
    .max(24 * 60 * 60 * 1000),
});
export type CctvAttemptRequest = z.infer<typeof CctvAttemptRequest>;

export const CctvStepKey = z.enum([
  'observed',
  'threatIdentified',
  'hangingRecognised',
  'candidatesRelevant',
  'replyAnticipated',
  'decisionReasonable',
]);
export type CctvStepKey = z.infer<typeof CctvStepKey>;

export const CctvAttemptResponse = z.object({
  result: z.object({
    observed: z.boolean(),
    threatIdentified: z.boolean(),
    hangingRecognised: z.boolean().nullable(),
    candidatesRelevant: z.boolean(),
    decisionReasonable: z.boolean(),
    replyAnticipated: z.boolean().nullable(),
    moveGrade: z.enum(['best', 'acceptable', 'incorrect']),
  }),
  truth: z.object({
    lastMove: SanMoveDto,
    newlyAttacked: z.array(z.string()),
    inCheck: z.boolean(),
    threatened: z.array(z.object({ square: z.string(), role: z.string(), gain: z.number() })),
    mateThreats: z.array(SanMoveDto),
  }),
  moveSan: z.string(),
  candidatesSan: z.array(z.string()),
  replySan: z.string().nullable(),
  expectedReply: SanMoveDto.nullable(),
  best: SanMoveDto,
  acceptableSan: z.array(z.string()),
  /** Engine lines from the position in SAN, best first. */
  lines: z.array(z.array(z.string())),
  explanation: z.string(),
  gameMoveSan: z.string().nullable(),
});
export type CctvAttemptResponse = z.infer<typeof CctvAttemptResponse>;
