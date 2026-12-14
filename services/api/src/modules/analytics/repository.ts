import { sql } from 'kysely';
import type { DB } from '@chesslab/db';
import { countsForTimeClasses, DEFAULT_TIME_CLASSES, gameName } from '@chesslab/chess-domain';
import { getSettings } from '../settings/repository.js';
import type { AnalyticsInput } from './compute.js';

/** Load everything the overview needs. Only games where the player's colour is known count. */
export async function loadAnalyticsInput(
  db: DB,
  userId: string,
  now: Date,
): Promise<AnalyticsInput> {
  const [settings, allGames, pending, mistakes, playerMoves, attempts, exercises, cctv] =
    await Promise.all([
      getSettings(db, userId),
      db
        .selectFrom('games')
        .select([
          'id',
          'result',
          'playerColor',
          'opening',
          'timeControl',
          'white',
          'black',
          sql<Date>`coalesce(played_at, imported_at)`.as('date'),
          sql<boolean>`exists (select 1 from analyses a where a.game_id = games.id and a.status = 'done')`.as(
            'analysed',
          ),
        ])
        .where('userId', '=', userId)
        .where('playerColor', 'is not', null)
        .execute(),
      db
        .selectFrom('analyses')
        .select((eb) => eb.fn.countAll<string>().as('n'))
        .where('userId', '=', userId)
        .where('status', 'in', ['queued', 'running'])
        .executeTakeFirstOrThrow(),
      db
        .selectFrom('mistakes')
        .select([
          'gameId',
          'ply',
          'category',
          'severity',
          'fenBefore',
          'clockMs',
          'playedSan',
          'bestSan',
          'explanation',
        ])
        .where('userId', '=', userId)
        .execute(),
      // Positions right after one of the player's moves: the opponent is to move.
      db
        .selectFrom('positions')
        .innerJoin('games', 'games.id', 'positions.gameId')
        .select([
          'positions.gameId',
          'positions.ply',
          'positions.fen',
          'positions.clockMs',
          'positions.moveSan',
        ])
        .where('games.userId', '=', userId)
        .where('positions.ply', '>', 0)
        .where(
          sql<boolean>`split_part(positions.fen, ' ', 2) = case games.player_color when 'white' then 'b' else 'w' end`,
        )
        .execute(),
      db
        .selectFrom('exerciseAttempts')
        .innerJoin('exercises', 'exercises.id', 'exerciseAttempts.exerciseId')
        .select([
          'exerciseAttempts.createdAt',
          'exerciseAttempts.grade',
          'exerciseAttempts.attemptNumber',
          'exercises.category',
        ])
        .where('exerciseAttempts.userId', '=', userId)
        .execute(),
      db
        .selectFrom('exercises')
        .innerJoin('trainingCards', 'trainingCards.exerciseId', 'exercises.id')
        .select(['exercises.category', sql<boolean>`training_cards.due_at <= ${now}`.as('due')])
        .where('exercises.userId', '=', userId)
        .execute(),
      db
        .selectFrom('cctvAttempts')
        .select([
          'createdAt',
          'checksOk',
          'capturesOk',
          'threatsOk',
          'safeMove',
          'vulnAware',
          'timeMs',
        ])
        .where('userId', '=', userId)
        .where('version', '=', 2)
        .execute(),
    ]);

  // Only the chosen time classes count (blitz and daily are left out by default).
  const timeClasses = settings.timeClasses ?? DEFAULT_TIME_CLASSES;
  const games = allGames.filter((g) => countsForTimeClasses(g.timeControl, timeClasses));

  return {
    now,
    timeClasses,
    excludedGames: allGames.length - games.length,
    games: games.map((g) => ({
      id: g.id,
      date: new Date(g.date),
      result: g.result,
      playerColor: g.playerColor!,
      opening: g.opening,
      timeControl: g.timeControl,
      name: gameName(g.white, g.black, g.date, g.playerColor),
      analysed: g.analysed,
    })),
    pendingAnalyses: Number(pending.n),
    mistakes,
    playerMoves,
    attempts,
    exercises,
    cctv: cctv.map((c) => ({
      createdAt: c.createdAt,
      checksOk: c.checksOk === true,
      capturesOk: c.capturesOk === true,
      threatsOk: c.threatsOk === true,
      safeMove: c.safeMove === true,
      vulnAware: c.vulnAware === true,
      timeMs: c.timeMs,
    })),
  };
}
