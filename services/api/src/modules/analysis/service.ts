import type { AnalyseResponse } from '@chesslab/api-contracts';
import { LOCAL_USER_ID, type AnalysisLimits, type DB } from '@chesslab/db';
import type { JobQueue } from './queue.js';
import { activeAnalysis, createAnalysis, markFailed } from './repository.js';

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
