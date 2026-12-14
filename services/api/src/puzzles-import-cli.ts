import { parseArgs } from 'node:util';
import { createDb, migrateToLatest } from '@chesslab/db';
import { loadConfig } from './config.js';
import { DEFAULT_IMPORT, importPuzzles, openPuzzleFile } from './modules/puzzles/import.js';

// Usage: npm run puzzles:import -- <lichess_db_puzzle.csv.zst> [--min-plays 300] [--min-popularity 80]
//        [--min-rating 400] [--max-rating 2400]
const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    'min-plays': { type: 'string' },
    'min-popularity': { type: 'string' },
    'min-rating': { type: 'string' },
    'max-rating': { type: 'string' },
  },
});
const path = positionals[0];
if (!path) {
  console.error('Give the path to lichess_db_puzzle.csv.zst (or .csv).');
  process.exit(1);
}
const num = (v: string | undefined, d: number) => (v === undefined ? d : Number(v));
const opts = {
  minPlays: num(values['min-plays'], DEFAULT_IMPORT.minPlays),
  minPopularity: num(values['min-popularity'], DEFAULT_IMPORT.minPopularity),
  minRating: num(values['min-rating'], DEFAULT_IMPORT.minRating),
  maxRating: num(values['max-rating'], DEFAULT_IMPORT.maxRating),
};

// Defaults to the Docker Compose database, reachable from the host on port 5432.
const db = createDb(
  loadConfig({
    DATABASE_URL: 'postgres://chesslab:chesslab@localhost:5432/chesslab',
    ...process.env,
  }).DATABASE_URL,
);
try {
  await migrateToLatest(db as never);
  const started = Date.now();
  const r = await importPuzzles(db, openPuzzleFile(path), opts, (read, kept) =>
    console.log(`… ${read.toLocaleString()} read, ${kept.toLocaleString()} kept`),
  );
  console.log(
    `Done in ${Math.round((Date.now() - started) / 1000)} s: ${r.read.toLocaleString()} puzzles read, ${r.kept.toLocaleString()} kept.`,
  );
} finally {
  await db.destroy();
}
