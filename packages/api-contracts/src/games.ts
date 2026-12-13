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
  status: z.enum(['imported', 'duplicate', 'failed']),
  gameId: z.string().optional(),
  label: z.string(),
  error: z.string().optional(),
});
export const ImportResponse = z.object({
  imported: z.number().int(),
  duplicates: z.number().int(),
  failed: z.number().int(),
  results: z.array(ImportResult),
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

export const Settings = z.object({
  lichessUsername: z.string().trim().max(50),
  chesscomUsername: z.string().trim().max(50),
});
export type Settings = z.infer<typeof Settings>;
