import { PgBoss } from 'pg-boss';
import pino from 'pino';
import {
  ANALYSE_GAME_QUEUE,
  ANALYSE_QUEUE_OPTIONS,
  AnalyseGameJob,
} from '@blindspot/api-contracts';
import { createDb, migrateToLatest } from '@blindspot/db';
import { analyseGame } from './analysis/analyse-game.js';
import { dbAnalysisStore } from './analysis/store.js';
import { reviewOutdated } from './analysis/review.js';
import { loadConfig } from './config.js';
import { EnginePool } from '@blindspot/engine';

const config = loadConfig();
const log = pino({ level: config.LOG_LEVEL });
const db = createDb(config.DATABASE_URL);
const store = dbAnalysisStore(db);
const pool = new EnginePool(config.ENGINE_CONCURRENCY, {
  path: config.STOCKFISH_PATH,
  threads: config.ENGINE_THREADS,
  hashMb: config.ENGINE_HASH_MB,
});

// Fail fast if the engine binary is missing or broken.
const probe = await pool.acquire();
log.info({ engine: probe.engine.id }, 'engine ready');
probe.release();

// The API also migrates on start; Kysely's migration lock makes running both safe, and
// the worker must not read new columns before they exist.
await migrateToLatest(db as never);
// Mistake rules changed since some games were analysed: re-review them from stored evals.
const rereviewed = await reviewOutdated(db);
if (rereviewed) log.info({ games: rereviewed }, 're-reviewed games with updated mistake rules');

const boss = new PgBoss(config.DATABASE_URL);
boss.on('error', (err) => log.error({ err }, 'queue error'));
await boss.start();
if (!(await boss.getQueue(ANALYSE_GAME_QUEUE))) {
  await boss.createQueue(ANALYSE_GAME_QUEUE, ANALYSE_QUEUE_OPTIONS);
}

await boss.work(
  ANALYSE_GAME_QUEUE,
  { localConcurrency: config.ENGINE_CONCURRENCY, batchSize: 1 },
  async ([job]) => {
    if (!job) return;
    const { analysisId } = AnalyseGameJob.parse(job.data);
    const started = Date.now();
    const held = await pool.acquire();
    try {
      log.info({ analysisId }, 'analysis started');
      await analyseGame(analysisId, store, held.engine);
      log.info({ analysisId, ms: Date.now() - started }, 'analysis finished');
    } catch (err) {
      log.error({ err, analysisId }, 'analysis failed');
      throw err;
    } finally {
      held.release();
    }
  },
);
log.info({ concurrency: config.ENGINE_CONCURRENCY }, 'worker started');

const shutdown = async (signal: string) => {
  log.info({ signal }, 'worker shutting down');
  await boss.stop({ graceful: true, timeout: 20_000 });
  await pool.close();
  await db.destroy();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
