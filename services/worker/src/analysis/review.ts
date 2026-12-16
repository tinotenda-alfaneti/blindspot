import {
  buildExercise,
  buildThreatExercise,
  CLASSIFIER_VERSION,
  THREAT_CATEGORY,
  playerRating,
  positionFromFen,
  positionKey,
  reviewGame,
  type ReviewEval,
} from '@blindspot/chess-domain';
import type { DB } from '@blindspot/db';

/**
 * Classify the player's mistakes for a finished analysis and store them.
 * Idempotent: re-running replaces the analysis' mistakes. Returns the count stored.
 */
export async function storeReview(db: DB, analysisId: string): Promise<number> {
  const analysis = await db
    .selectFrom('analyses')
    .innerJoin('games', 'games.id', 'analyses.gameId')
    .select(['analyses.gameId', 'analyses.userId', 'games.playerColor', 'games.headers'])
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
      .select(['ply', 'depth', 'lines', 'terminal'])
      .where('analysisId', '=', analysisId)
      .execute(),
  ]);
  const evals = new Map<number, ReviewEval>(
    evalRows.map((e) => [e.ply, { lines: e.lines, terminal: e.terminal }]),
  );
  const clocks = new Map(positions.map((p) => [p.ply, p.clockMs]));
  const mistakes = reviewGame(positions, evals, analysis.playerColor);

  const depths = new Map(evalRows.map((e) => [e.ply, e.depth]));
  const rating = playerRating(analysis.headers, analysis.playerColor);

  await db.transaction().execute(async (trx) => {
    // The newest analysis of a game replaces the mistakes of earlier ones.
    await trx.deleteFrom('mistakes').where('gameId', '=', analysis.gameId).execute();
    if (mistakes.length === 0) return;
    const inserted = await trx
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
      .returning(['id', 'ply'])
      .execute();
    const mistakeIds = new Map(inserted.map((r) => [r.ply, r.id]));

    for (const m of mistakes) {
      const before = evals.get(m.ply - 1);
      if (!before) continue;
      const depth = depths.get(m.ply - 1) ?? 0;
      const afterLines = evals.get(m.ply)?.lines;
      const drafts = [];
      const move = buildExercise(m, before.lines, depth, { afterLines, rating });
      if (move)
        drafts.push({
          ...move,
          kind: 'move' as const,
          category: m.category,
          explanation: m.explanation,
        });
      // The same mistake as "what did they threaten?", when the move ignored a threat.
      const threat = buildThreatExercise(m, depth, { afterLines, rating, playedSan: m.playedSan });
      if (threat) drafts.push({ ...threat, kind: 'threat' as const, category: THREAT_CATEGORY });
      for (const draft of drafts) {
        // Upsert by (game, ply, kind): re-analysing refreshes the exercise but keeps its history.
        const ex = await trx
          .insertInto('exercises')
          .values({
            userId: analysis.userId,
            gameId: analysis.gameId,
            mistakeId: mistakeIds.get(m.ply) ?? null,
            ply: m.ply,
            kind: draft.kind,
            sideToMove: draft.sideToMove,
            fen: draft.fen,
            positionKey: positionKey(positionFromFen(draft.fen)),
            category: draft.category,
            prompt: draft.prompt,
            bestUci: draft.bestUci,
            bestSan: draft.bestSan,
            acceptableUci: JSON.stringify(draft.acceptableUci),
            solutionLine: JSON.stringify(draft.solutionLine),
            explanation: draft.explanation,
            difficulty: draft.difficulty,
          })
          .onConflict((oc) =>
            oc.constraint('exercises_game_ply_kind_unique').doUpdateSet((eb) => ({
              mistakeId: eb.ref('excluded.mistakeId'),
              category: eb.ref('excluded.category'),
              sideToMove: eb.ref('excluded.sideToMove'),
              fen: eb.ref('excluded.fen'),
              positionKey: eb.ref('excluded.positionKey'),
              prompt: eb.ref('excluded.prompt'),
              bestUci: eb.ref('excluded.bestUci'),
              bestSan: eb.ref('excluded.bestSan'),
              acceptableUci: eb.ref('excluded.acceptableUci'),
              solutionLine: eb.ref('excluded.solutionLine'),
              explanation: eb.ref('excluded.explanation'),
              difficulty: eb.ref('excluded.difficulty'),
            })),
          )
          .returning('id')
          .executeTakeFirstOrThrow();
        await trx
          .insertInto('trainingCards')
          .values({ exerciseId: ex.id, userId: analysis.userId })
          .onConflict((oc) => oc.column('exerciseId').doNothing())
          .execute();
      }
    }
  });
  await retireStaleExercises(db, analysis.gameId);
  await db
    .updateTable('analyses')
    .set({ classifierVersion: CLASSIFIER_VERSION })
    .where('id', '=', analysisId)
    .execute();
  return mistakes.length;
}

/**
 * Exercises whose mistake no longer exists (or no longer makes an exercise) leave the
 * training queue. The exercise and its attempts stay, so past accuracy is kept.
 */
async function retireStaleExercises(db: DB, gameId: string): Promise<void> {
  await db
    .deleteFrom('trainingCards')
    .where('exerciseId', 'in', (eb) =>
      eb
        .selectFrom('exercises')
        .leftJoin('mistakes', 'mistakes.id', 'exercises.mistakeId')
        .select('exercises.id')
        .where('exercises.gameId', '=', gameId)
        .where((w) =>
          w.or([w('exercises.mistakeId', 'is', null), w('mistakes.category', '=', 'unclassified')]),
        ),
    )
    .execute();
}

/**
 * Re-review the latest finished analysis of each game whose mistakes came from older
 * rules. Uses the stored engine lines only. Returns how many games were re-reviewed.
 */
export async function reviewOutdated(db: DB): Promise<number> {
  const rows = await db
    .selectFrom('analyses')
    .select(['id', 'gameId', 'classifierVersion'])
    .distinctOn('gameId')
    .where('status', '=', 'done')
    .orderBy('gameId')
    .orderBy('createdAt', 'desc')
    .execute();
  const outdated = rows.filter((r) => r.classifierVersion < CLASSIFIER_VERSION);
  for (const r of outdated) await storeReview(db, r.id);
  return outdated.length;
}
