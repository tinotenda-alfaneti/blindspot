import type { Migration } from 'kysely/migration';
import * as m0001 from './0001_init.js';

// Static list, so migrations bundle cleanly. Add new migrations here in order.
export const migrations: Record<string, Migration> = {
  '0001_init': m0001,
};
