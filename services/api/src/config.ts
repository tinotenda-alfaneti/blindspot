import { z } from 'zod';

const Env = z.object({
  DATABASE_URL: z.string().url(),
  PORT: z.coerce.number().int().positive().default(3000),
  HOST: z.string().default('0.0.0.0'),
  /** Stockfish search depth per position for new analyses. */
  ANALYSIS_DEPTH: z.coerce.number().int().min(8).max(40).default(18),
  ANALYSIS_MULTIPV: z.coerce.number().int().min(1).max(5).default(3),
  /** Lesson files; found automatically from the working directory when unset. */
  ACADEMY_DIR: z.string().optional(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

export type Config = z.infer<typeof Env>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = Env.safeParse(env);
  if (!parsed.success) {
    // Report only the variable names, never their values: they may contain secrets.
    const fields = parsed.error.issues.map((i) => i.path.join('.')).join(', ');
    throw new Error(`Invalid configuration: ${fields}`);
  }
  return parsed.data;
}
