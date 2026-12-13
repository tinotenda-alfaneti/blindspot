import { sql } from 'kysely';
import type { DB } from '@chesslab/db';

/**
 * CCTV positions come from the user's exercises (positions where they went wrong). An exercise
 * at ply p is the position after ply p-1; the opponent's last move led there from ply p-2.
 */
export async function nextCctvExercise(db: DB, userId: string) {
  return (
    db
      .selectFrom('exercises')
      .innerJoin('games', 'games.id', 'exercises.gameId')
      .select([
        'exercises.id',
        'exercises.gameId',
        'exercises.ply',
        'exercises.fen',
        'exercises.sideToMove',
        'games.white',
        'games.black',
        'games.playerColor',
        'games.playedAt',
      ])
      .select((eb) =>
        eb
          .selectFrom('cctvAttempts')
          .select((e) => e.fn.countAll<string>().as('n'))
          .whereRef('cctvAttempts.exerciseId', '=', 'exercises.id')
          .as('attempts'),
      )
      .where('exercises.userId', '=', userId)
      .where('exercises.ply', '>=', 2)
      // Fewest CCTV attempts first, then least recently practised, then at random.
      .orderBy(sql`(select count(*) from cctv_attempts c where c.exercise_id = exercises.id)`)
      .orderBy(
        sql`(select max(created_at) from cctv_attempts c where c.exercise_id = exercises.id) nulls first`,
      )
      .orderBy(sql`random()`)
      .limit(1)
      .executeTakeFirst()
  );
}

export async function cctvExercise(db: DB, userId: string, exerciseId: string) {
  return db
    .selectFrom('exercises')
    .select([
      'id',
      'gameId',
      'ply',
      'fen',
      'bestUci',
      'bestSan',
      'acceptableUci',
      'solutionLine',
      'explanation',
    ])
    .where('userId', '=', userId)
    .where('id', '=', exerciseId)
    .where('ply', '>=', 2)
    .executeTakeFirst();
}

/** The opponent's last move into the exercise position, and the position before it. */
export async function lastMoveInto(db: DB, gameId: string, ply: number) {
  const rows = await db
    .selectFrom('positions')
    .select(['ply', 'fen', 'moveUci'])
    .where('gameId', '=', gameId)
    .where('ply', 'in', [ply - 2, ply - 1])
    .execute();
  const prev = rows.find((r) => r.ply === ply - 2);
  const cur = rows.find((r) => r.ply === ply - 1);
  if (!prev || !cur?.moveUci) return null;
  return { prevFen: prev.fen, lastMoveUci: cur.moveUci };
}

/** Engine PVs for the exercise position from the game's latest finished analysis. */
export async function engineLines(db: DB, gameId: string, positionPly: number) {
  const row = await db
    .selectFrom('positionEvals')
    .innerJoin('analyses', 'analyses.id', 'positionEvals.analysisId')
    .select('positionEvals.lines')
    .where('analyses.gameId', '=', gameId)
    .where('analyses.status', '=', 'done')
    .where('positionEvals.ply', '=', positionPly)
    .orderBy('analyses.createdAt', 'desc')
    .limit(1)
    .executeTakeFirst();
  return row?.lines.map((l) => l.pv) ?? [];
}
