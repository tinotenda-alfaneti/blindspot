import { createDb, migrateToLatest } from '@chesslab/db';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createPgBossQueue } from './modules/analysis/queue.js';
import { findResourcesFile, loadCatalogue } from './modules/pathways/catalogue.js';
import { LazyEnginePlayer } from './modules/playout/engine.js';

const config = loadConfig();
const db = createDb(config.DATABASE_URL);

const applied = await migrateToLatest(db as never);

// The queue is created before the app (whose logger reports queue errors).
const onQueueError = { handle: (_err: Error): void => {} };
const jobs = await createPgBossQueue(config.DATABASE_URL, (e) => onQueueError.handle(e));

const catalogue = await loadCatalogue(findResourcesFile());

const player = new LazyEnginePlayer(config.STOCKFISH_PATH);
const app = await buildApp({
  db,
  player,
  resources: catalogue.resources,
  queue: jobs.queue,
  limits: { depth: config.ANALYSIS_DEPTH, multipv: config.ANALYSIS_MULTIPV },
  logger: {
    level: config.LOG_LEVEL,
    redact: ['req.headers.authorization', 'req.headers.cookie'],
  },
});
onQueueError.handle = (err) => app.log.error({ err }, 'queue error');
if (applied.length) app.log.info({ applied }, 'migrations applied');
if (catalogue.problems.length)
  app.log.warn({ problems: catalogue.problems }, 'some resources were skipped');
app.log.info({ resources: catalogue.resources.length }, 'learning resources loaded');

const shutdown = async (signal: string) => {
  app.log.info({ signal }, 'shutting down');
  await app.close();
  await player.close();
  await jobs.stop();
  await db.destroy();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

await app.listen({ port: config.PORT, host: config.HOST });
