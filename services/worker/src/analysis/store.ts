import { sql } from 'kysely';
import type { DB } from '@blindspot/db';
import type { AnalysisStore } from './analyse-game.js';
import { storeReview } from './review.js';

export function dbAnalysisStore(db: DB): AnalysisStore {
  return {
    async load(analysisId) {
      const analysis = await db
        .selectFrom('analyses')
        .select(['gameId', 'limits'])
        .where('id', '=', analysisId)
        .executeTakeFirst();
      if (!analysis) return null;
      const [positions, done] = await Promise.all([
        db
          .selectFrom('positions')
          .select(['ply', 'fen'])
          .where('gameId', '=', analysis.gameId)
          .orderBy('ply')
          .execute(),
        db.selectFrom('positionEvals').select('ply').where('analysisId', '=', analysisId).execute(),
      ]);
      return { limits: analysis.limits, positions, donePlies: new Set(done.map((d) => d.ply)) };
    },

    async markRunning(analysisId, engine, total) {
      await db
        .updateTable('analyses')
        .set({
          status: 'running',
          engineName: engine.name,
          engineVersion: engine.version,
          total,
          error: null,
          startedAt: sql<Date>`coalesce(started_at, now())`,
        })
        .where('id', '=', analysisId)
        .execute();
    },

    async saveEval(analysisId, rec, progress) {
      await db.transaction().execute(async (trx) => {
        await trx
          .insertInto('positionEvals')
          .values({
            analysisId,
            ply: rec.ply,
            depth: rec.depth,
            nodes: rec.nodes,
            lines: JSON.stringify(rec.lines),
            terminal: rec.terminal,
          })
          .onConflict((oc) =>
            oc.columns(['analysisId', 'ply']).doUpdateSet((eb) => ({
              depth: eb.ref('excluded.depth'),
              nodes: eb.ref('excluded.nodes'),
              lines: eb.ref('excluded.lines'),
              terminal: eb.ref('excluded.terminal'),
            })),
          )
          .execute();
        await trx.updateTable('analyses').set({ progress }).where('id', '=', analysisId).execute();
      });
    },

    async markDone(analysisId) {
      // Mistakes are stored before the analysis is reported as done.
      await storeReview(db, analysisId);
      await db
        .updateTable('analyses')
        .set({ status: 'done', finishedAt: new Date(), error: null })
        .where('id', '=', analysisId)
        .execute();
    },

    async markFailed(analysisId, error) {
      await db
        .updateTable('analyses')
        .set({ status: 'failed', error: error.slice(0, 500), finishedAt: new Date() })
        .where('id', '=', analysisId)
        .execute();
    },
  };
}
