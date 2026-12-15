import { countsForTimeClasses } from '@blindspot/chess-domain';
import type { AnalyseResponse } from '@blindspot/api-contracts';
import { LOCAL_USER_ID, type AnalysisLimits, type DB } from '@blindspot/db';
import type { JobQueue } from './queue.js';
import { activeAnalysis, createAnalysis, markFailed } from './repository.js';

/**
 * Of these games, the ones worth offering for analysis: in the counted time classes, with
 * no analysis done, queued or running. Keeps the given order.
 */
export async function worthAnalysing(
  db: DB,
  userId: string,
  ids: string[],
  timeClasses: string[],
): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await db
    .selectFrom('games')
    .select(['id', 'timeControl'])
    .where('userId', '=', userId)
    .where('id', 'in', ids)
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
    .execute();
  const ok = new Set(
    rows.filter((r) => countsForTimeClasses(r.timeControl, timeClasses)).map((r) => r.id),
  );
  return ids.filter((id) => ok.has(id));
}

/** Queue an analysis for a game unless one is already queued or running. */
export async function requestAnalysis(
  db: DB,
  queue: JobQueue,
  limits: AnalysisLimits,
  game: { id: string; plies: number },
): Promise<AnalyseResponse> {
  const active = await activeAnalysis(db, game.id);
  if (active) return { analysisId: active.id, status: active.status };
  const created = await createAnalysis(db, LOCAL_USER_ID, game.id, limits, game.plies + 1);
  if (!created) {
    // Lost a race with a concurrent request: report the analysis it created.
    const winner = await activeAnalysis(db, game.id);
    if (!winner) throw new Error('Analysis conflict');
    return { analysisId: winner.id, status: winner.status };
  }
  try {
    await queue.enqueueAnalysis(created.id);
  } catch (err) {
    await markFailed(db, created.id, 'Could not queue analysis');
    throw err;
  }
  return { analysisId: created.id, status: created.status };
}
