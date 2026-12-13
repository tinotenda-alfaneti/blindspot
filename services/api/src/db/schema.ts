import type { ColumnType, Generated, Selectable } from 'kysely';

export const LOCAL_USER_ID = '00000000-0000-0000-0000-000000000001';

type Json<T> = ColumnType<T, string, string>;

export interface UserSettings {
  lichessUsername?: string;
  chesscomUsername?: string;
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

export interface Database {
  users: UsersTable;
  games: GamesTable;
  positions: PositionsTable;
}

export type GameRow = Selectable<GamesTable>;
