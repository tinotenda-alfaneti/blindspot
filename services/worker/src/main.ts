import pg from 'pg';
import pino from 'pino';
import { loadConfig } from './config.js';

const config = loadConfig();
const log = pino({ level: config.LOG_LEVEL });
const pool = new pg.Pool({ connectionString: config.DATABASE_URL, max: 4 });

await pool.query('select 1');
log.info({ concurrency: config.ENGINE_CONCURRENCY }, 'worker started');

// Job processing arrives in stage 4; for now the worker proves connectivity.
const heartbeat = setInterval(() => log.debug('worker heartbeat'), 30_000);

const shutdown = async (signal: string) => {
  log.info({ signal }, 'worker shutting down');
  clearInterval(heartbeat);
  await pool.end();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
