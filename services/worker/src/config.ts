import { z } from 'zod';

const Env = z.object({
  DATABASE_URL: z.string().url(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  STOCKFISH_PATH: z.string().default('stockfish'),
  /** Number of Stockfish processes, i.e. games analysed in parallel. */
  ENGINE_CONCURRENCY: z.coerce.number().int().min(1).max(16).default(2),
  ENGINE_THREADS: z.coerce.number().int().min(1).max(64).default(1),
  ENGINE_HASH_MB: z.coerce.number().int().min(16).max(4096).default(64),
});

export type WorkerConfig = z.infer<typeof Env>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): WorkerConfig {
  const parsed = Env.safeParse(env);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((i) => i.path.join('.')).join(', ');
    throw new Error(`Invalid configuration: ${fields}`);
  }
  return parsed.data;
}
