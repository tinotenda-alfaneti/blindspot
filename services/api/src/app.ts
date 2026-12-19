import Fastify, { type FastifyError, type FastifyServerOptions } from 'fastify';
import { sql } from 'kysely';
import type { AnalysisLimits, DB } from '@blindspot/db';
import { currentMigration } from '@blindspot/db';
import { healthRoutes, type HealthProbe } from './modules/health/routes.js';
import { analysisRoutes } from './modules/analysis/routes.js';
import type { JobQueue } from './modules/analysis/queue.js';
import { gamesRoutes } from './modules/games/routes.js';
import { settingsRoutes } from './modules/settings/routes.js';
import { trainingRoutes } from './modules/training/routes.js';
import { analyticsRoutes } from './modules/analytics/routes.js';
import { timeRoutes } from './modules/analytics/time.js';
import { insightsRoutes } from './modules/analytics/insights.js';
import { syncRoutes } from './modules/sync/routes.js';
import { reviewRoutes } from './modules/review/routes.js';
import type { FetchLike } from './modules/sync/clients.js';

export interface AppDeps {
  db?: DB;
  probe?: HealthProbe;
  queue?: JobQueue;
  limits?: AnalysisLimits;
  logger?: FastifyServerOptions['logger'];
  /** HTTP client for game sync; tests pass a fake. */
  fetch?: FetchLike;
}

export function dbProbe(db: DB): HealthProbe {
  return {
    ping: async () => {
      await sql`select 1`.execute(db);
    },
    migration: () => currentMigration(db as never),
  };
}

export async function buildApp(deps: AppDeps) {
  const app = Fastify({
    logger: deps.logger ?? false,
    bodyLimit: 2 * 1024 * 1024,
  });

  app.setErrorHandler((err: FastifyError, req, reply) => {
    const status = err.statusCode && err.statusCode >= 400 ? err.statusCode : 500;
    if (status >= 500) req.log.error({ err }, 'request failed');
    reply.code(status).send({
      error: {
        code: err.code ?? 'INTERNAL',
        message: status >= 500 ? 'Internal error' : err.message,
      },
    });
  });
  app.setNotFoundHandler((_req, reply) => {
    reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Route not found' } });
  });

  const probe = deps.probe ?? (deps.db ? dbProbe(deps.db) : undefined);
  if (!probe) throw new Error('buildApp requires db or probe');

  await app.register(
    async (v1) => {
      await v1.register(healthRoutes, { probe });
      if (deps.db) {
        await v1.register(gamesRoutes, { db: deps.db });
        await v1.register(settingsRoutes, { db: deps.db });
        await v1.register(trainingRoutes, { db: deps.db });
        await v1.register(analyticsRoutes, { db: deps.db });
        await v1.register(reviewRoutes, { db: deps.db });
        await v1.register(timeRoutes, { db: deps.db });
        await v1.register(insightsRoutes, { db: deps.db });
        await v1.register(syncRoutes, {
          db: deps.db,
          fetch: deps.fetch ?? ((url, init) => fetch(url, init)),
          queue: deps.queue,
          limits: deps.limits ?? { depth: 18, multipv: 3 },
        });
        if (deps.queue) {
          await v1.register(analysisRoutes, {
            db: deps.db,
            queue: deps.queue,
            limits: deps.limits ?? { depth: 18, multipv: 3 },
          });
        }
      }
    },
    { prefix: '/api/v1' },
  );

  return app;
}
