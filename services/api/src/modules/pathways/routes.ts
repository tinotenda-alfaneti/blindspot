import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  SetResourceStatusRequest,
  type PathwaysResponse,
  type ResourceFile,
  type SetResourceStatusResponse,
} from '@chesslab/api-contracts';
import { LOCAL_USER_ID, type DB } from '@chesslab/db';
import { notFound, validate } from '../../http.js';
import { loadAnalyticsInput } from '../analytics/repository.js';
import { categoriesFor, learningNeeds, recommend, transfer } from './recommend.js';

const IdParams = z.object({ id: z.string().max(100) });

export async function pathwaysRoutes(
  app: FastifyInstance,
  { db, resources }: { db: DB; resources: ResourceFile[] },
) {
  const statusRows = () =>
    db.selectFrom('resourceStatus').selectAll().where('userId', '=', LOCAL_USER_ID).execute();

  app.get('/pathways', async (): Promise<PathwaysResponse> => {
    const [input, rows, exerciseCounts] = await Promise.all([
      loadAnalyticsInput(db, LOCAL_USER_ID, new Date()),
      statusRows(),
      db
        .selectFrom('exercises')
        .select(['category', (eb) => eb.fn.countAll<string>().as('n')])
        .where('userId', '=', LOCAL_USER_ID)
        .groupBy('category')
        .execute(),
    ]);
    const statuses = new Map(rows.map((r) => [r.resourceId, r.status]));
    const needs = learningNeeds(input.games, input.mistakes);
    return {
      analysedGames: input.games.filter((g) => g.analysed).length,
      needs,
      recommendations: recommend(
        needs,
        resources,
        statuses,
        new Map(exerciseCounts.map((c) => [c.category, Number(c.n)])),
      ),
      transfer: transfer(resources, rows, input.games, input.mistakes, input.attempts),
      statuses: Object.fromEntries(statuses),
      catalogue: resources,
    };
  });

  /** Mark a resource started / completed / not useful (null clears it). */
  app.put('/pathways/resources/:id', async (req): Promise<SetResourceStatusResponse> => {
    const { id } = validate(IdParams, req.params);
    const { status } = validate(SetResourceStatusRequest, req.body);
    const resource = resources.find((r) => r.id === id);
    if (!resource) throw notFound('Resource');
    if (status === null) {
      await db
        .deleteFrom('resourceStatus')
        .where('userId', '=', LOCAL_USER_ID)
        .where('resourceId', '=', id)
        .execute();
      return { status: null, exercisesQueued: 0 };
    }
    const now = new Date();
    const prev = (await statusRows()).find((r) => r.resourceId === id);
    await db
      .insertInto('resourceStatus')
      .values({
        userId: LOCAL_USER_ID,
        resourceId: id,
        status,
        startedAt: prev?.startedAt ?? (status === 'not_useful' ? null : now),
        completedAt: status === 'completed' ? (prev?.completedAt ?? now) : null,
        updatedAt: now,
      })
      .onConflict((oc) =>
        oc.columns(['userId', 'resourceId']).doUpdateSet((eb) => ({
          status: eb.ref('excluded.status'),
          startedAt: eb.ref('excluded.startedAt'),
          completedAt: eb.ref('excluded.completedAt'),
          updatedAt: eb.ref('excluded.updatedAt'),
        })),
      )
      .execute();

    let exercisesQueued = 0;
    const categories = categoriesFor(resource);
    if (status === 'completed' && prev?.status !== 'completed' && categories.length) {
      // Completing a resource brings this concept's exercises from your own games back now.
      const r = await db
        .updateTable('trainingCards')
        .set({ dueAt: now })
        .where('userId', '=', LOCAL_USER_ID)
        .where('dueAt', '>', now)
        .where('exerciseId', 'in', (eb) =>
          eb
            .selectFrom('exercises')
            .select('id')
            .where('userId', '=', LOCAL_USER_ID)
            .where('category', 'in', categories),
        )
        .executeTakeFirst();
      exercisesQueued = Number(r.numUpdatedRows);
    }
    return { status, exercisesQueued };
  });
}
