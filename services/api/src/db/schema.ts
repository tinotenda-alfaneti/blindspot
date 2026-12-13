import type { ColumnType, Generated } from 'kysely';

export const LOCAL_USER_ID = '00000000-0000-0000-0000-000000000001';

export interface UserSettings {
  lichessUsername?: string;
  chesscomUsername?: string;
}

export interface UsersTable {
  id: Generated<string>;
  settings: ColumnType<UserSettings, string | UserSettings, string | UserSettings>;
  createdAt: Generated<Date>;
}

export interface Database {
  users: UsersTable;
}
