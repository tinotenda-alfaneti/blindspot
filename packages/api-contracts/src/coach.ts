import { z } from 'zod';

const Uci = z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/, 'Invalid move');
const Side = z.enum(['white', 'black']);
const ThemeDto = z.object({ theme: z.string(), label: z.string() });

// ---- Puzzles (local copy of the Lichess puzzle database) ----

export const PuzzleMode = z.enum(['focus', 'mixed', 'review', 'woodpecker']);
export type PuzzleMode = z.infer<typeof PuzzleMode>;

export const WoodpeckerCycleDto = z.object({
  cycle: z.number().int(),
  done: z.number().int(),
  solved: z.number().int(),
  timeMs: z.number().int(),
  startedAt: z.string(),
  finishedAt: z.string().nullable(),
});
export const WoodpeckerSetDto = z.object({
  id: z.string(),
  name: z.string(),
  size: z.number().int(),
  createdAt: z.string(),
  cycles: z.array(WoodpeckerCycleDto),
});
export type WoodpeckerSetDto = z.infer<typeof WoodpeckerSetDto>;

export const PuzzleStatusResponse = z.object({
  /** Puzzles in the local database (0 until the file is imported). */
  installed: z.number().int(),
  rating: z.number().int(),
  attempts: z.number().int(),
  /** Share solved cleanly over the last 50 attempts. */
  recentRate: z.number().nullable(),
  reviewsDue: z.number().int(),
  focusThemes: z.array(ThemeDto),
  themeStats: z.array(ThemeDto.extend({ attempts: z.number().int(), solved: z.number().int() })),
  sets: z.array(WoodpeckerSetDto),
});
export type PuzzleStatusResponse = z.infer<typeof PuzzleStatusResponse>;

export const PuzzleDto = z.object({
  id: z.string(),
  /** Position before the opponent's move that sets the puzzle up. */
  fen: z.string(),
  lastMove: z.string(),
  side: Side,
  /** Moves the player has to find. */
  playerMoves: z.number().int(),
  mode: PuzzleMode,
  setId: z.string().nullable(),
  cycle: z.number().int().nullable(),
  /** 1-based position in the Woodpecker set. */
  index: z.number().int().nullable(),
  setSize: z.number().int().nullable(),
});
export type PuzzleDto = z.infer<typeof PuzzleDto>;

export const PuzzleNextResponse = z.object({
  puzzle: PuzzleDto.nullable(),
  /** Why there is no puzzle, when there is none. */
  reason: z.string().nullable(),
});
export type PuzzleNextResponse = z.infer<typeof PuzzleNextResponse>;

export const PuzzleAttemptRequest = z.object({
  puzzleId: z.string().min(1).max(10),
  mode: PuzzleMode,
  setId: z.guid().nullable(),
  /** Solved without a wrong move, a hint or giving up. */
  solved: z.boolean(),
  timeMs: z
    .number()
    .int()
    .min(0)
    .max(24 * 3600 * 1000),
});
export type PuzzleAttemptRequest = z.infer<typeof PuzzleAttemptRequest>;

export const PuzzleAttemptResponse = z.object({
  solutionSan: z.array(z.string()),
  startFen: z.string(),
  themes: z.array(ThemeDto),
  puzzleRating: z.number().int(),
  ratingBefore: z.number().int(),
  ratingAfter: z.number().int(),
  gameUrl: z.string(),
  nextReviewDays: z.number().int().nullable(),
});
export type PuzzleAttemptResponse = z.infer<typeof PuzzleAttemptResponse>;

export const CreateWoodpeckerRequest = z.object({
  size: z.number().int().min(20).max(500),
  name: z.string().max(60).optional(),
});
export type CreateWoodpeckerRequest = z.infer<typeof CreateWoodpeckerRequest>;

// ---- Play it out against the engine ----

export const PlayoutGoal = z.enum(['mate', 'promote', 'draw', 'convert', 'hold']);
export const PlayoutLevel = z.enum(['beginner', 'club', 'strong', 'max']);
export type PlayoutLevel = z.infer<typeof PlayoutLevel>;
const PlayoutResult = z.enum(['success', 'fail', 'resigned']);

export const PlayoutDrillDto = z.object({
  id: z.string(),
  title: z.string(),
  fen: z.string(),
  side: Side,
  goal: PlayoutGoal,
  moveLimit: z.number().int(),
  idea: z.string(),
  level: z.number().int(),
  tries: z.number().int(),
  successes: z.number().int(),
});
export type PlayoutDrillDto = z.infer<typeof PlayoutDrillDto>;

export const PlayoutGamePositionDto = z.object({
  ref: z.string(),
  kind: z.enum(['convert', 'hold']),
  fen: z.string(),
  side: Side,
  goal: PlayoutGoal,
  moveLimit: z.number().int(),
  gameId: z.string(),
  gameName: z.string(),
  ply: z.number().int(),
  /** Player's winning chances at the start (0–100). */
  playerWin: z.number(),
  tries: z.number().int(),
  successes: z.number().int(),
});
export type PlayoutGamePositionDto = z.infer<typeof PlayoutGamePositionDto>;

export const PlayoutListResponse = z.object({
  drills: z.array(PlayoutDrillDto),
  fromGames: z.array(PlayoutGamePositionDto),
});
export type PlayoutListResponse = z.infer<typeof PlayoutListResponse>;

export const PlayoutMoveRequest = z.object({
  startFen: z.string().max(100),
  /** Every move from the start, ending with the player's latest. */
  moves: z.array(Uci).min(1).max(400),
  goal: PlayoutGoal,
  side: Side,
  moveLimit: z.number().int().min(1).max(200),
  level: PlayoutLevel,
});
export type PlayoutMoveRequest = z.infer<typeof PlayoutMoveRequest>;

export const PlayoutVerdictDto = z.object({
  status: z.enum(['continue', 'success', 'fail']),
  reason: z.string().nullable(),
});

export const PlayoutMoveResponse = z.object({
  reply: z.object({ uci: z.string(), san: z.string() }).nullable(),
  fen: z.string(),
  playerWin: z.number().nullable(),
  verdict: PlayoutVerdictDto,
});
export type PlayoutMoveResponse = z.infer<typeof PlayoutMoveResponse>;

export const PlayoutFinishRequest = z.object({
  kind: z.enum(['endgame', 'convert', 'hold']),
  ref: z.string().max(64),
  startFen: z.string().max(100),
  side: Side,
  goal: PlayoutGoal,
  level: PlayoutLevel,
  moves: z.array(Uci).max(400),
  result: PlayoutResult,
  reason: z.string().max(200),
});
export type PlayoutFinishRequest = z.infer<typeof PlayoutFinishRequest>;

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

// ---- Weekly plan ----

export const PLAN_KEYS = [
  'games',
  'selfReviews',
  'exercises',
  'puzzles',
  'cctv',
  'endgames',
  'readingMinutes',
  'phonePuzzleDays',
] as const;
export const PlanKey = z.enum(PLAN_KEYS);
export type PlanKey = z.infer<typeof PlanKey>;
export const PlanTargets = z.record(PlanKey, z.number().int().min(0).max(1000));
export type PlanTargets = z.infer<typeof PlanTargets>;
/** Changing some targets; the rest keep their values. */
export const PlanTargetsPatch = z.partialRecord(PlanKey, z.number().int().min(0).max(1000));
export type PlanTargetsPatch = z.infer<typeof PlanTargetsPatch>;

export const ActivityKind = z.enum(['reading', 'phone_puzzles']);
export const ActivityDto = z.object({
  id: z.string(),
  kind: ActivityKind,
  minutes: z.number().int(),
  note: z.string(),
  day: z.string(),
});
export type ActivityDto = z.infer<typeof ActivityDto>;

export const PlanResponse = z.object({
  weekStart: z.string(),
  targets: PlanTargets,
  done: PlanTargets,
  /** Weeks in a row (before this one) with at least three quarters of the plan done. */
  streakWeeks: z.number().int(),
  /** Weakest mistake categories in recent games, most frequent first. */
  focus: z.array(z.string()),
  /** Lichess puzzle themes for phone practice, matching the focus. */
  phoneThemes: z.array(ThemeDto.extend({ url: z.string() })),
  /** Newest games that still need a self-review. */
  toReview: z.array(z.object({ gameId: z.string(), gameName: z.string() })),
  log: z.array(ActivityDto),
});
export type PlanResponse = z.infer<typeof PlanResponse>;

export const LogActivityRequest = z.object({
  kind: ActivityKind,
  minutes: z.number().int().min(1).max(600),
  note: z.string().max(200).optional(),
  day: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});
export type LogActivityRequest = z.infer<typeof LogActivityRequest>;

// ---- Guess the move (study games, e.g. from a book) ----

export const GuessGameDto = z.object({
  id: z.string(),
  title: z.string(),
  side: Side,
  total: z.number().int(),
  bestMatched: z.number().int().nullable(),
  lastMatched: z.number().int().nullable(),
  attempts: z.number().int(),
  updatedAt: z.string(),
});
export type GuessGameDto = z.infer<typeof GuessGameDto>;

export const GuessGameDetail = GuessGameDto.extend({ pgn: z.string() });
export type GuessGameDetail = z.infer<typeof GuessGameDetail>;

export const GuessListResponse = z.object({ games: z.array(GuessGameDto) });
export type GuessListResponse = z.infer<typeof GuessListResponse>;

export const CreateGuessGameRequest = z.object({
  title: z.string().min(1).max(120),
  pgn: z.string().min(1).max(200_000),
  side: Side,
});
export type CreateGuessGameRequest = z.infer<typeof CreateGuessGameRequest>;

export const GuessResultRequest = z.object({ matched: z.number().int().min(0).max(500) });
export type GuessResultRequest = z.infer<typeof GuessResultRequest>;

// ---- Rating line and training volume; clock use ----

export const RatingResponse = z.object({
  points: z.array(
    z.object({
      gameId: z.string(),
      date: z.string(),
      source: z.string(),
      timeClass: z.string().nullable(),
      rating: z.number().int(),
    }),
  ),
  weeks: z.array(
    z.object({
      weekStart: z.string(),
      games: z.number().int(),
      exercises: z.number().int(),
      puzzles: z.number().int(),
      cctv: z.number().int(),
      playouts: z.number().int(),
    }),
  ),
});
export type RatingResponse = z.infer<typeof RatingResponse>;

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
