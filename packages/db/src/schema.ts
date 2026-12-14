import type { ColumnType, Generated, Selectable } from 'kysely';

export const LOCAL_USER_ID = '00000000-0000-0000-0000-000000000001';

type Json<T> = ColumnType<T, string, string>;

export interface UserSettings {
  lichessUsername?: string;
  chesscomUsername?: string;
  analyseSynced?: boolean;
  /** Time classes that count in the metrics (default rapid + classical). */
  timeClasses?: string[];
  /** New exercises per day (default 10). */
  newPerDay?: number;
  /** Weekly plan targets (see the plan module for defaults). */
  plan?: Partial<Record<string, number>>;
  /** ISO time each source was last synced successfully. */
  sync?: { lichess?: string; chesscom?: string };
}

export interface UsersTable {
  id: Generated<string>;
  settings: Json<UserSettings>;
  createdAt: Generated<Date>;
}

export interface GamesTable {
  id: Generated<string>;
  userId: string;
  pgn: string;
  headers: Json<Record<string, string>>;
  hash: string;
  white: string;
  black: string;
  result: string;
  source: string;
  playedAt: Date | null;
  eco: string | null;
  opening: string | null;
  timeControl: string | null;
  playerColor: 'white' | 'black' | null;
  startFen: string;
  plies: number;
  importedAt: Generated<Date>;
}

export interface PositionsTable {
  gameId: string;
  ply: number;
  fen: string;
  positionKey: string;
  moveUci: string | null;
  moveSan: string | null;
  clockMs: number | null;
}

export type AnalysisStatus = 'queued' | 'running' | 'done' | 'failed';

export interface AnalysisLimits {
  depth: number;
  multipv: number;
}

export interface AnalysesTable {
  id: Generated<string>;
  userId: string;
  gameId: string;
  status: AnalysisStatus;
  engineName: string | null;
  engineVersion: string | null;
  limits: Json<AnalysisLimits>;
  progress: Generated<number>;
  total: number;
  error: string | null;
  createdAt: Generated<Date>;
  startedAt: Date | null;
  finishedAt: Date | null;
  classifierVersion: Generated<number>;
}

/** One engine line, from White's point of view. Exactly one of cp / mate is set. */
export interface StoredLine {
  pv: string[];
  cp: number | null;
  mate: number | null;
}

export interface PositionEvalsTable {
  analysisId: string;
  ply: number;
  depth: number;
  nodes: ColumnType<string | null, number | null, number | null>;
  lines: Json<StoredLine[]>;
  terminal: 'checkmate' | 'stalemate' | null;
}

export type Severity = 'inaccuracy' | 'mistake' | 'blunder';

export interface MistakesTable {
  id: Generated<string>;
  userId: string;
  gameId: string;
  analysisId: string;
  ply: number;
  side: 'white' | 'black';
  fenBefore: string;
  playedUci: string;
  playedSan: string;
  bestUci: string;
  bestSan: string;
  bestLine: Json<string[]>;
  replyLine: Json<string[]>;
  severity: Severity;
  category: string;
  winBefore: number;
  winAfter: number;
  evidence: Json<Record<string, unknown>>;
  explanation: string;
  clockMs: number | null;
  createdAt: Generated<Date>;
}

export interface ExercisesTable {
  id: Generated<string>;
  userId: string;
  gameId: string;
  mistakeId: string | null;
  ply: number;
  sideToMove: 'white' | 'black';
  fen: string;
  positionKey: string;
  category: string;
  prompt: string;
  bestUci: string;
  bestSan: string;
  acceptableUci: Json<string[]>;
  solutionLine: Json<string[]>;
  explanation: string;
  difficulty: number;
  createdAt: Generated<Date>;
}

export interface TrainingCardsTable {
  exerciseId: string;
  userId: string;
  dueAt: ColumnType<Date, Date | undefined, Date>;
  intervalDays: Generated<number>;
  reps: Generated<number>;
  lapses: Generated<number>;
  lastReviewedAt: Date | null;
}

export interface ExerciseAttemptsTable {
  id: Generated<string>;
  userId: string;
  exerciseId: string;
  moveUci: string;
  moveSan: string;
  grade: 'best' | 'acceptable' | 'incorrect';
  timeMs: number;
  attemptNumber: number;
  createdAt: Generated<Date>;
}

export interface CctvAttemptsTable {
  id: Generated<string>;
  userId: string;
  exerciseId: string;
  answer: Json<unknown>;
  /** 1: the old Observe/Threats/Candidates/Calculate steps. 2: Checks, Captures, Threats, Vulnerabilities. */
  version: Generated<number>;
  checksOk: boolean | null;
  capturesOk: boolean | null;
  threatsOk: boolean | null;
  /** The chosen move had no vulnerabilities. */
  safeMove: boolean | null;
  /** The player's own verdict on their move matched the board. */
  vulnAware: boolean | null;
  observed: boolean | null;
  threatIdentified: boolean | null;
  hangingRecognised: boolean | null;
  candidatesRelevant: boolean | null;
  decisionReasonable: boolean | null;
  replyAnticipated: boolean | null;
  moveUci: string;
  timeMs: number;
  createdAt: Generated<Date>;
}

export interface RepertoireMovesTable {
  id: Generated<string>;
  userId: string;
  color: 'white' | 'black';
  parentKey: string;
  fenBefore: string;
  moveUci: string;
  moveSan: string;
  positionKey: string;
  fenAfter: string;
  mover: 'white' | 'black';
  comment: Generated<string>;
  createdAt: Generated<Date>;
}

export interface RepertoireCardsTable {
  userId: string;
  color: 'white' | 'black';
  positionKey: string;
  fen: string;
  dueAt: Generated<Date>;
  intervalDays: Generated<number>;
  reps: Generated<number>;
  lapses: Generated<number>;
  lastReviewedAt: Date | null;
}

export interface ResourceStatusTable {
  userId: string;
  resourceId: string;
  status: 'started' | 'completed' | 'not_useful';
  startedAt: Date | null;
  completedAt: Date | null;
  updatedAt: Date;
}

export interface PuzzlesTable {
  id: string;
  fen: string;
  moves: string[];
  rating: number;
  ratingDev: number;
  popularity: number;
  plays: number;
  themes: string[];
  gameUrl: string;
  openingTags: string[];
  rand: Generated<number>;
}

export interface WoodpeckerSetsTable {
  id: Generated<string>;
  userId: string;
  name: string;
  puzzleIds: string[];
  createdAt: Generated<Date>;
}

export type PuzzleMode = 'focus' | 'mixed' | 'review' | 'woodpecker';

export interface PuzzleAttemptsTable {
  id: Generated<string>;
  userId: string;
  puzzleId: string;
  mode: PuzzleMode;
  setId: string | null;
  cycle: number | null;
  solved: boolean;
  timeMs: number;
  ratingBefore: number;
  ratingAfter: number;
  createdAt: Generated<Date>;
}

export interface PuzzleReviewsTable {
  userId: string;
  puzzleId: string;
  dueAt: Date;
  intervalDays: number;
  lapses: Generated<number>;
}

export interface PlayoutsTable {
  id: Generated<string>;
  userId: string;
  /** 'endgame' (a drill), 'convert' or 'hold' (a position from the player's games). */
  kind: string;
  /** Drill id or mistake id. */
  ref: string;
  startFen: string;
  side: 'white' | 'black';
  goal: string;
  level: string;
  moves: string[];
  result: 'success' | 'fail' | 'resigned';
  reason: string;
  createdAt: Generated<Date>;
}

export interface SelfReviewMark {
  ply: number;
  note: string;
}

export interface SelfReviewsTable {
  gameId: string;
  userId: string;
  marks: Json<SelfReviewMark[]>;
  submittedAt: Date | null;
  updatedAt: Generated<Date>;
}

export interface ActivityLogTable {
  id: Generated<string>;
  userId: string;
  /** 'reading' or 'phone_puzzles' (training done away from ChessLab). */
  kind: string;
  minutes: number;
  note: Generated<string>;
  day: ColumnType<Date, string, string>;
  createdAt: Generated<Date>;
}

export interface GuessGamesTable {
  id: Generated<string>;
  userId: string;
  title: string;
  pgn: string;
  side: 'white' | 'black';
  total: number;
  bestMatched: number | null;
  lastMatched: number | null;
  attempts: Generated<number>;
  createdAt: Generated<Date>;
  updatedAt: Generated<Date>;
}

export interface Database {
  users: UsersTable;
  games: GamesTable;
  positions: PositionsTable;
  analyses: AnalysesTable;
  positionEvals: PositionEvalsTable;
  mistakes: MistakesTable;
  exercises: ExercisesTable;
  trainingCards: TrainingCardsTable;
  exerciseAttempts: ExerciseAttemptsTable;
  cctvAttempts: CctvAttemptsTable;
  repertoireMoves: RepertoireMovesTable;
  repertoireCards: RepertoireCardsTable;
  resourceStatus: ResourceStatusTable;
  puzzles: PuzzlesTable;
  woodpeckerSets: WoodpeckerSetsTable;
  puzzleAttempts: PuzzleAttemptsTable;
  puzzleReviews: PuzzleReviewsTable;
  playouts: PlayoutsTable;
  selfReviews: SelfReviewsTable;
  activityLog: ActivityLogTable;
  guessGames: GuessGamesTable;
}

export type GameRow = Selectable<GamesTable>;
export type AnalysisRow = Selectable<AnalysesTable>;
export type MistakeRow = Selectable<MistakesTable>;
export type ExerciseRow = Selectable<ExercisesTable>;
