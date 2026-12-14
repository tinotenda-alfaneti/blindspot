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

/** Target time for one full CCTV run: fast enough to use on every move in a rapid game. */
export const CCTV_TARGET_MS = 30_000;

export const CctvAttemptRequest = z.object({
  exerciseId: z.guid(),
  /** C, C, T: the moves the player listed for each step. */
  checks: z.array(Uci).max(60),
  captures: z.array(Uci).max(60),
  threats: z.array(Uci).max(60),
  /** V: the move chosen, the player's own verdict, and the pieces they think it leaves open. */
  move: Uci,
  claimsSafe: z.boolean(),
  vulnerable: z.array(Square).max(16),
  timeMs: z
    .number()
    .int()
    .min(0)
    .max(24 * 60 * 60 * 1000),
});
export type CctvAttemptRequest = z.infer<typeof CctvAttemptRequest>;

/** Progress figures per step: the four letters, plus whether the player judged their move right. */
export const CctvStepKey = z.enum(['checks', 'captures', 'threats', 'safeMove', 'vulnAware']);
export type CctvStepKey = z.infer<typeof CctvStepKey>;

const ListResult = z.object({
  found: z.array(SanMoveDto),
  missed: z.array(SanMoveDto),
  wrong: z.array(SanMoveDto),
  ok: z.boolean(),
});

export const CctvCaptureDto = SanMoveDto.extend({
  role: z.string(),
  gain: z.number(),
  verdict: z.enum(['wins', 'even', 'loses']),
});
export const CctvThreatDto = SanMoveDto.extend({
  kind: z.enum(['mate', 'material']),
  target: z.string().nullable(),
  square: z.string().nullable(),
  gain: z.number(),
});

export const CctvAttemptResponse = z.object({
  result: z.object({
    checks: ListResult,
    captures: ListResult,
    threats: ListResult,
    safeMove: z.boolean(),
    vulnAware: z.boolean(),
    moveGrade: z.enum(['best', 'acceptable', 'incorrect']),
  }),
  facts: z.object({
    checks: z.array(SanMoveDto),
    captures: z.array(CctvCaptureDto),
    threats: z.array(CctvThreatDto),
  }),
  vulnerabilities: z.object({
    safe: z.boolean(),
    hanging: z.array(z.object({ square: z.string(), role: z.string(), gain: z.number() })),
    mates: z.array(SanMoveDto),
    forks: z.array(SanMoveDto.extend({ targets: z.array(z.string()) })),
    checks: z.array(SanMoveDto),
  }),
  moveSan: z.string(),
  best: SanMoveDto,
  acceptableSan: z.array(z.string()),
  /** Engine lines from the position in SAN, best first. */
  lines: z.array(z.array(z.string())),
  explanation: z.string(),
  gameMoveSan: z.string().nullable(),
  timeMs: z.number().int(),
  targetMs: z.number().int(),
});
export type CctvAttemptResponse = z.infer<typeof CctvAttemptResponse>;
