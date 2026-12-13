import type { FastifyInstance } from 'fastify';
import type { AnalyticsOverview } from '@chesslab/api-contracts';
import { LOCAL_USER_ID, type DB } from '@chesslab/db';
import { computeOverview } from './compute.js';
import { loadAnalyticsInput } from './repository.js';

export async function analyticsRoutes(app: FastifyInstance, { db }: { db: DB }) {
  app.get('/analytics/overview', async (): Promise<AnalyticsOverview> => {
    return computeOverview(await loadAnalyticsInput(db, LOCAL_USER_ID, new Date()));
  });
}
