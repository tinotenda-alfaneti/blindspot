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
  /** The player's own notes by ply ("12": "text"), e.g. from their study; null = none given. */
  notes: ColumnType<Record<string, string> | null, string | null | undefined, string | null>;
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
  /** 'move': find the best move. 'threat': find what the opponent threatens. */
  kind: ColumnType<'move' | 'threat', 'move' | 'threat' | undefined, 'move' | 'threat'>;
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
  selfReviews: SelfReviewsTable;
}

export type GameRow = Selectable<GamesTable>;
export type AnalysisRow = Selectable<AnalysesTable>;
export type MistakeRow = Selectable<MistakesTable>;
export type ExerciseRow = Selectable<ExercisesTable>;
