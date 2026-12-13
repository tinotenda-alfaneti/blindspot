import { loadConfig } from './config.js';
import { createDb } from '@chesslab/db';
import { migrateToLatest } from '@chesslab/db';

const db = createDb(loadConfig().DATABASE_URL);
try {
  const applied = await migrateToLatest(db as never);
  console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'Database is up to date');
} finally {
  await db.destroy();
}
