import { reviewGame, type ReviewEval } from '@chesslab/chess-domain';
import type { DB } from '@chesslab/db';

/**
 * Classify the player's mistakes for a finished analysis and store them.
 * Idempotent: re-running replaces the analysis' mistakes. Returns the count stored.
 */
export async function storeReview(db: DB, analysisId: string): Promise<number> {
  const analysis = await db
    .selectFrom('analyses')
    .innerJoin('games', 'games.id', 'analyses.gameId')
    .select(['analyses.gameId', 'analyses.userId', 'games.playerColor'])
    .where('analyses.id', '=', analysisId)
    .executeTakeFirst();
  // Without knowing which side the player had, we can't say whose mistakes they are.
  if (!analysis?.playerColor) return 0;

  const [positions, evalRows] = await Promise.all([
    db
      .selectFrom('positions')
      .select(['ply', 'fen', 'moveUci', 'moveSan', 'clockMs'])
      .where('gameId', '=', analysis.gameId)
      .orderBy('ply')
      .execute(),
    db
      .selectFrom('positionEvals')
      .select(['ply', 'lines', 'terminal'])
      .where('analysisId', '=', analysisId)
      .execute(),
  ]);
  const evals = new Map<number, ReviewEval>(
    evalRows.map((e) => [e.ply, { lines: e.lines, terminal: e.terminal }]),
  );
  const clocks = new Map(positions.map((p) => [p.ply, p.clockMs]));
  const mistakes = reviewGame(positions, evals, analysis.playerColor);

  await db.transaction().execute(async (trx) => {
    await trx.deleteFrom('mistakes').where('analysisId', '=', analysisId).execute();
    if (mistakes.length === 0) return;
    await trx
      .insertInto('mistakes')
      .values(
        mistakes.map((m) => ({
          userId: analysis.userId,
          gameId: analysis.gameId,
          analysisId,
          ply: m.ply,
          side: analysis.playerColor!,
          fenBefore: m.fenBefore,
          playedUci: m.playedUci,
          playedSan: m.playedSan,
          bestUci: m.bestUci,
          bestSan: m.bestSan,
          bestLine: JSON.stringify(m.bestLine),
          replyLine: JSON.stringify(m.replyLine),
          severity: m.severity,
          category: m.category,
          winBefore: m.winBefore,
          winAfter: m.winAfter,
          evidence: JSON.stringify(m.evidence),
          explanation: m.explanation,
          clockMs: clocks.get(m.ply) ?? null,
        })),
      )
      .execute();
  });
  return mistakes.length;
}
