import { sql } from 'kysely';
import type { DB } from '@chesslab/db';

const exerciseColumns = [
  'exercises.id',
  'exercises.fen',
  'exercises.sideToMove',
  'exercises.prompt',
  'exercises.category',
  'exercises.difficulty',
  'exercises.gameId',
  'exercises.ply',
  'exercises.bestUci',
  'exercises.bestSan',
  'exercises.acceptableUci',
  'exercises.solutionLine',
  'exercises.explanation',
  'games.white',
  'games.black',
  'games.playerColor',
  'games.playedAt',
  'trainingCards.intervalDays',
  'trainingCards.reps',
  'trainingCards.lapses',
  'trainingCards.dueAt',
] as const;

function exercisesWithCards(db: DB, userId: string) {
  return db
    .selectFrom('exercises')
    .innerJoin('trainingCards', 'trainingCards.exerciseId', 'exercises.id')
    .innerJoin('games', 'games.id', 'exercises.gameId')
    .where('exercises.userId', '=', userId);
}

/** Most overdue card first; easier exercises first among equally due ones. */
export async function nextDue(db: DB, userId: string, now: Date) {
  return exercisesWithCards(db, userId)
    .select(exerciseColumns)
    .select((eb) =>
      eb
        .selectFrom('exerciseAttempts')
        .select((e) => e.fn.countAll<string>().as('n'))
        .whereRef('exerciseAttempts.exerciseId', '=', 'exercises.id')
        .as('attempts'),
    )
    .where('trainingCards.dueAt', '<=', now)
    .orderBy('trainingCards.dueAt')
    .orderBy('exercises.difficulty')
    .limit(1)
    .executeTakeFirst();
}

export async function dueStats(db: DB, userId: string, now: Date) {
  const row = await db
    .selectFrom('trainingCards')
    .select([
      sql<string>`count(*) filter (where due_at <= ${now})`.as('due'),
      sql<Date | null>`min(due_at) filter (where due_at > ${now})`.as('nextDueAt'),
    ])
    .where('userId', '=', userId)
    .executeTakeFirstOrThrow();
  return { dueCount: Number(row.due), nextDueAt: row.nextDueAt };
}

export async function exerciseForAttempt(db: DB, userId: string, exerciseId: string) {
  return exercisesWithCards(db, userId)
    .select(exerciseColumns)
    .where('exercises.id', '=', exerciseId)
    .executeTakeFirst();
}

export async function gameMoveSan(db: DB, gameId: string, ply: number) {
  const row = await db
    .selectFrom('positions')
    .select('moveSan')
    .where('gameId', '=', gameId)
    .where('ply', '=', ply)
    .executeTakeFirst();
  return row?.moveSan ?? null;
}

export async function history(db: DB, userId: string, limit: number) {
  return db
    .selectFrom('exerciseAttempts')
    .innerJoin('exercises', 'exercises.id', 'exerciseAttempts.exerciseId')
    .select([
      'exerciseAttempts.id',
      'exerciseAttempts.exerciseId',
      'exercises.category',
      'exerciseAttempts.grade',
      'exerciseAttempts.moveSan',
      'exerciseAttempts.timeMs',
      'exerciseAttempts.attemptNumber',
      'exerciseAttempts.createdAt',
    ])
    .where('exerciseAttempts.userId', '=', userId)
    .orderBy('exerciseAttempts.createdAt', 'desc')
    .limit(limit)
    .execute();
}
