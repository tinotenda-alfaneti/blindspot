import { z } from 'zod';

export const MAX_IMPORT_BYTES = 1_000_000;

export const Side = z.enum(['white', 'black']);
export const AnalysisStatus = z.enum(['queued', 'running', 'done', 'failed']);

export const ImportRequest = z.object({
  pgn: z.string().min(1, 'PGN is empty').max(MAX_IMPORT_BYTES, 'PGN is larger than 1 MB'),
});
export type ImportRequest = z.infer<typeof ImportRequest>;

export const ImportResult = z.object({
  index: z.number().int(),
  status: z.enum(['imported', 'duplicate', 'annotated', 'failed']),
  gameId: z.string().optional(),
  label: z.string(),
  error: z.string().optional(),
});
export const ImportResponse = z.object({
  imported: z.number().int(),
  duplicates: z.number().int(),
  failed: z.number().int(),
  results: z.array(ImportResult),
  /** New games worth analysing: in the counted time classes and not analysed or queued. */
  toAnalyse: z.array(z.string()).optional(),
});
export type ImportResponse = z.infer<typeof ImportResponse>;

export const GameSummary = z.object({
  id: z.string(),
  white: z.string(),
  black: z.string(),
  result: z.string(),
  source: z.enum(['lichess', 'chesscom', 'other', 'sync_lichess', 'sync_chesscom']).or(z.string()),
  playedAt: z.string().nullable(),
  importedAt: z.string(),
  eco: z.string().nullable(),
  opening: z.string().nullable(),
  timeControl: z.string().nullable(),
  playerColor: Side.nullable(),
  plies: z.number().int(),
  /** First move in SAN, e.g. "e4"; null for a game with no moves. */
  firstMove: z.string().nullable(),
  analysisStatus: AnalysisStatus.nullable(),
});
export type GameSummary = z.infer<typeof GameSummary>;

export const GameList = z.object({ games: z.array(GameSummary), total: z.number().int() });
export type GameList = z.infer<typeof GameList>;

export const PositionDto = z.object({
  ply: z.number().int(),
  fen: z.string(),
  moveUci: z.string().nullable(),
  moveSan: z.string().nullable(),
  clockMs: z.number().int().nullable(),
});
export type PositionDto = z.infer<typeof PositionDto>;

export const GameDetail = GameSummary.extend({
  pgn: z.string(),
  headers: z.record(z.string(), z.string()),
  positions: z.array(PositionDto),
});
export type GameDetail = z.infer<typeof GameDetail>;

export const TimeClass = z.enum(['bullet', 'blitz', 'rapid', 'classical', 'daily']);
export type TimeClass = z.infer<typeof TimeClass>;

export const Settings = z.object({
  lichessUsername: z.string().trim().max(50),
  chesscomUsername: z.string().trim().max(50),
  /** Queue Stockfish analysis for games brought in by sync. Off by default. */
  analyseSynced: z.boolean().default(false),
  /** Which games count in Progress, Learn and "Analyse all". Rapid and classical by default. */
  timeClasses: z.array(TimeClass).min(1).default(['rapid', 'classical']),
  /** New exercises introduced per day; reviews of seen ones always come first. */
  newPerDay: z.number().int().min(1).max(50).default(10),
});
export type Settings = z.infer<typeof Settings>;

export const EngineLineDto = z.object({
  pv: z.array(z.string()),
  cp: z.number().nullable(),
  mate: z.number().nullable(),
});
export type EngineLineDto = z.infer<typeof EngineLineDto>;

export const PositionEvalDto = z.object({
  ply: z.number().int(),
  depth: z.number().int(),
  lines: z.array(EngineLineDto),
  terminal: z.enum(['checkmate', 'stalemate']).nullable(),
});
export type PositionEvalDto = z.infer<typeof PositionEvalDto>;

export const Severity = z.enum(['inaccuracy', 'mistake', 'blunder']);
export type Severity = z.infer<typeof Severity>;

export const MistakeDto = z.object({
  id: z.string(),
  ply: z.number().int(),
  severity: Severity,
  category: z.string(),
  playedSan: z.string(),
  bestSan: z.string(),
  bestLine: z.array(z.string()),
  replyLine: z.array(z.string()),
  winBefore: z.number(),
  winAfter: z.number(),
  explanation: z.string(),
});
export type MistakeDto = z.infer<typeof MistakeDto>;

export const AnalysisDto = z.object({
  id: z.string(),
  status: AnalysisStatus,
  progress: z.number().int(),
  total: z.number().int(),
  engine: z.string().nullable(),
  limits: z.object({ depth: z.number().int(), multipv: z.number().int() }),
  error: z.string().nullable(),
  createdAt: z.string(),
  finishedAt: z.string().nullable(),
  evals: z.array(PositionEvalDto),
  mistakes: z.array(MistakeDto),
});
export type AnalysisDto = z.infer<typeof AnalysisDto>;

export const AnalysisResponse = z.object({ analysis: AnalysisDto.nullable() });
export type AnalysisResponse = z.infer<typeof AnalysisResponse>;

export const AnalyseResponse = z.object({ analysisId: z.string(), status: AnalysisStatus });
export type AnalyseResponse = z.infer<typeof AnalyseResponse>;

export const AnalyseAllResponse = z.object({
  /** Games newly queued for analysis. */
  queued: z.number().int(),
  /** Games already analysed or already in the queue. */
  skipped: z.number().int(),
});
export type AnalyseAllResponse = z.infer<typeof AnalyseAllResponse>;
