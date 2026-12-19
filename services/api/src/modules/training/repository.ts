import { sql } from 'kysely';
import type { DB } from '@blindspot/db';

const exerciseColumns = [
  'exercises.id',
  'exercises.kind',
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
  'games.notes',
  'games.pgn',
  'trainingCards.intervalDays',
  'trainingCards.reps',
  'trainingCards.lapses',
  'trainingCards.dueAt',
  // The named tactic, if the mistake's evidence has one (see chess-domain motifs).
  sql<string | null>`mistakes.evidence->>'motif'`.as('motif'),
  // The original mistake, for the board-only feedback (exchange counts, move verdict).
  'mistakes.playedUci',
  'mistakes.playedSan',
  'mistakes.severity',
  'mistakes.replyLine',
] as const;

function exercisesWithCards(db: DB, userId: string) {
  return db
    .selectFrom('exercises')
    .innerJoin('trainingCards', 'trainingCards.exerciseId', 'exercises.id')
    .innerJoin('games', 'games.id', 'exercises.gameId')
    .leftJoin('mistakes', 'mistakes.id', 'exercises.mistakeId')
    .where('exercises.userId', '=', userId);
}

/** One exercise with its card and how often it has been attempted. */
export async function exerciseWithAttempts(db: DB, userId: string, exerciseId: string) {
  return exercisesWithCards(db, userId)
    .select(exerciseColumns)
    .select((eb) =>
      eb
        .selectFrom('exerciseAttempts')
        .select((e) => e.fn.countAll<string>().as('n'))
        .whereRef('exerciseAttempts.exerciseId', '=', 'exercises.id')
        .as('attempts'),
    )
    .where('exercises.id', '=', exerciseId)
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

/** Every exercise in training (it has a card), with its attempt record, newest game first. */
export async function listExercises(db: DB, userId: string) {
  return exercisesWithCards(db, userId)
    .select([
      'exercises.id',
      'exercises.kind',
      'exercises.category',
      'exercises.gameId',
      'exercises.ply',
      'exercises.sideToMove',
      'games.white',
      'games.black',
      'games.playedAt',
      'games.playerColor',
      'games.notes',
      'games.pgn',
      'trainingCards.dueAt',
      sql<string | null>`mistakes.evidence->>'motif'`.as('motif'),
      sql<string>`(select count(*) from exercise_attempts a where a.exercise_id = exercises.id)`.as(
        'attempts',
      ),
      sql<string>`(select count(*) from exercise_attempts a where a.exercise_id = exercises.id and a.grade <> 'incorrect')`.as(
        'correct',
      ),
      sql<
        string | null
      >`(select a.grade from exercise_attempts a where a.exercise_id = exercises.id order by a.created_at desc limit 1)`.as(
        'lastGrade',
      ),
      sql<Date | null>`(select max(a.created_at) from exercise_attempts a where a.exercise_id = exercises.id)`.as(
        'lastAttemptAt',
      ),
    ])
    .orderBy(sql`games.played_at desc nulls last`)
    .orderBy('exercises.ply')
    .execute();
}
