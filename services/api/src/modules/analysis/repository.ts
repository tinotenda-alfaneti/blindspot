import type { AnalysisLimits, DB } from '@blindspot/db';

/** The analysis currently queued or running for a game, if any. */
export async function activeAnalysis(db: DB, gameId: string) {
  return db
    .selectFrom('analyses')
    .select(['id', 'status'])
    .where('gameId', '=', gameId)
    .where('status', 'in', ['queued', 'running'])
    .executeTakeFirst();
}

export async function createAnalysis(
  db: DB,
  userId: string,
  gameId: string,
  limits: AnalysisLimits,
  total: number,
) {
  return db
    .insertInto('analyses')
    .values({ userId, gameId, status: 'queued', limits: JSON.stringify(limits), total })
    .onConflict((oc) =>
      oc.column('gameId').where('status', 'in', ['queued', 'running']).doNothing(),
    )
    .returning(['id', 'status'])
    .executeTakeFirst();
}

export async function latestAnalysis(db: DB, gameId: string) {
  return db
    .selectFrom('analyses')
    .selectAll()
    .where('gameId', '=', gameId)
    .orderBy('createdAt', 'desc')
    .limit(1)
    .executeTakeFirst();
}

export async function analysisEvals(db: DB, analysisId: string) {
  return db
    .selectFrom('positionEvals')
    .select(['ply', 'depth', 'lines', 'terminal'])
    .where('analysisId', '=', analysisId)
    .orderBy('ply')
    .execute();
}

export async function markFailed(db: DB, analysisId: string, error: string) {
  await db
    .updateTable('analyses')
    .set({ status: 'failed', error, finishedAt: new Date() })
    .where('id', '=', analysisId)
    .execute();
}

export async function analysisMistakes(db: DB, analysisId: string) {
  return db
    .selectFrom('mistakes')
    .select([
      'id',
      'ply',
      'severity',
      'category',
      'playedSan',
      'bestSan',
      'bestLine',
      'replyLine',
      'winBefore',
      'winAfter',
      'explanation',
    ])
    .where('analysisId', '=', analysisId)
    .orderBy('ply')
    .execute();
}
