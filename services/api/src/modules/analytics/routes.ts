import type { FastifyInstance } from 'fastify';
import type { AnalyticsOverview } from '@blindspot/api-contracts';
import { LOCAL_USER_ID, type DB } from '@blindspot/db';
import { computeOverview } from './compute.js';
import { loadAnalyticsInput } from './repository.js';
import { loadSession } from '../training/queue.js';

export async function analyticsRoutes(app: FastifyInstance, { db }: { db: DB }) {
  app.get('/analytics/overview', async (): Promise<AnalyticsOverview> => {
    const now = new Date();
    const [input, session] = await Promise.all([
      loadAnalyticsInput(db, LOCAL_USER_ID, now),
      loadSession(db, LOCAL_USER_ID, now),
    ]);
    const o = computeOverview(input);
    // "Due" means today's session, the same number the Exercises page shows.
    o.training.due = session.order.length;
    if (o.insight)
      o.insight.due = session.order.filter((c) => c.category === o.insight!.category).length;
    return o;
  });
}
