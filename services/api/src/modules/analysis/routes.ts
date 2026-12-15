import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type {
  AnalyseAllResponse,
  AnalyseResponse,
  AnalysisResponse,
} from '@blindspot/api-contracts';
import { countsForTimeClasses, DEFAULT_TIME_CLASSES } from '@blindspot/chess-domain';
import { getSettings } from '../settings/repository.js';
import { LOCAL_USER_ID, type AnalysisLimits, type DB } from '@blindspot/db';
import { notFound, validate } from '../../http.js';
import { getGame } from '../games/repository.js';
import type { JobQueue } from './queue.js';
import { analysisEvals, analysisMistakes, latestAnalysis } from './repository.js';
import { requestAnalysis } from './service.js';

const IdParams = z.object({ id: z.guid('Invalid game id') });

export interface AnalysisRouteOpts {
  db: DB;
  queue: JobQueue;
  limits: AnalysisLimits;
}

export async function analysisRoutes(
  app: FastifyInstance,
  { db, queue, limits }: AnalysisRouteOpts,
) {
  app.post('/games/:id/analyse', async (req, reply): Promise<AnalyseResponse> => {
    const { id } = validate(IdParams, req.params);
    const game = await getGame(db, LOCAL_USER_ID, id);
    if (!game) throw notFound('Game');
    reply.code(202);
    return requestAnalysis(db, queue, limits, game);
  });

  // Queue every game in the chosen time classes that has no finished or pending analysis.
  // Only runs the local engine on games already stored; nothing is fetched.
  app.post('/games/analyse-all', async (_req, reply): Promise<AnalyseAllResponse> => {
    const settings = await getSettings(db, LOCAL_USER_ID);
    const classes = settings.timeClasses ?? DEFAULT_TIME_CLASSES;
    const games = await db
      .selectFrom('games')
      .select(['id', 'plies', 'timeControl'])
      .where('userId', '=', LOCAL_USER_ID)
      .where((eb) =>
        eb.not(
          eb.exists(
            eb
              .selectFrom('analyses')
              .select('analyses.id')
              .whereRef('analyses.gameId', '=', 'games.id')
              .where('analyses.status', 'in', ['done', 'queued', 'running']),
          ),
        ),
      )
      .orderBy('playedAt', 'desc')
      .execute();
    const wanted = games.filter((g) => countsForTimeClasses(g.timeControl, classes));
    for (const g of wanted) await requestAnalysis(db, queue, limits, g);
    reply.code(202);
    const total = await db
      .selectFrom('games')
      .select('timeControl')
      .where('userId', '=', LOCAL_USER_ID)
      .execute();
    const inScope = total.filter((g) => countsForTimeClasses(g.timeControl, classes)).length;
    return { queued: wanted.length, skipped: inScope - wanted.length };
  });

  app.get('/games/:id/analysis', async (req): Promise<AnalysisResponse> => {
    const { id } = validate(IdParams, req.params);
    if (!(await getGame(db, LOCAL_USER_ID, id))) throw notFound('Game');
    const a = await latestAnalysis(db, id);
    if (!a) return { analysis: null };
    return {
      analysis: {
        id: a.id,
        status: a.status,
        progress: a.progress,
        total: a.total,
        engine: a.engineName ? `${a.engineName} ${a.engineVersion ?? ''}`.trim() : null,
        limits: a.limits,
        error: a.error,
        createdAt: a.createdAt.toISOString(),
        finishedAt: a.finishedAt?.toISOString() ?? null,
        evals: await analysisEvals(db, a.id),
        mistakes: await analysisMistakes(db, a.id),
      },
    };
  });
}
