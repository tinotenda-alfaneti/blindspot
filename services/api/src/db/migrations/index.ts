import type { Migration } from 'kysely/migration';
import * as m0001 from './0001_init.js';
import * as m0002 from './0002_games.js';

// Static list, so migrations bundle cleanly. Add new migrations here in order.
export const migrations: Record<string, Migration> = {
  '0001_init': m0001,
  '0002_games': m0002,
};
