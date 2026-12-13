import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AnalyseResponse, AnalysisResponse } from '@chesslab/api-contracts';
import { LOCAL_USER_ID, type AnalysisLimits, type DB } from '@chesslab/db';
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
