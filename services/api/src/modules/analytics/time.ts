import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import { countsForTimeClasses, DEFAULT_TIME_CLASSES, gameName } from '@blindspot/chess-domain';
import type { TimeResponse } from '@blindspot/api-contracts';
import { LOCAL_USER_ID, type DB } from '@blindspot/db';
import { getSettings } from '../settings/repository.js';
import { gameCoachData } from '../review/data.js';

const avg = (xs: number[]) =>
  xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null;

/** Clock use over the recent analysed games (Progress, Clock tab). */
export async function timeRoutes(app: FastifyInstance, { db }: { db: DB }) {
  const userId = LOCAL_USER_ID;
  const scope = async () => (await getSettings(db, userId)).timeClasses ?? DEFAULT_TIME_CLASSES;

  app.get('/analytics/time', async (): Promise<TimeResponse> => {
    const timeClasses = await scope();
    const games = await db
      .selectFrom('games')
      .select(['id', 'white', 'black', 'playedAt', 'playerColor', 'timeControl'])
      .where('userId', '=', userId)
      .where((eb) =>
        eb.exists(
          eb
            .selectFrom('analyses')
            .select('analyses.id')
            .whereRef('analyses.gameId', '=', 'games.id')
            .where('analyses.status', '=', 'done'),
        ),
      )
      .where((eb) =>
        eb.exists(
          eb
            .selectFrom('positions')
            .select('positions.ply')
            .whereRef('positions.gameId', '=', 'games.id')
            .where('positions.clockMs', 'is not', null),
        ),
      )
      .orderBy(sql`coalesce(played_at, imported_at)`, 'desc')
      .limit(60)
      .execute();
    const scoped = games
      .filter((g) => countsForTimeClasses(g.timeControl, timeClasses))
      .slice(0, 20);
    const perGame: TimeResponse['perGame'] = [];
    const crit: number[] = [];
    const other: number[] = [];
    let criticalMoves = 0;
    let mistakes = 0;
    for (const g of scoped) {
      const d = await gameCoachData(db, userId, g.id);
      if (!d?.timeUse) continue;
      const u = d.timeUse;
      const critSet = new Set(d.critical.map((c) => c.ply));
      for (const t of d.moveTimes) (critSet.has(t.ply) ? crit : other).push(t.ms);
      criticalMoves += d.moveTimes.filter((t) => critSet.has(t.ply)).length;
      mistakes += d.mistakes.length;
      perGame.push({
        gameId: g.id,
        gameName: gameName(g.white, g.black, g.playedAt, g.playerColor),
        avgCriticalMs: u.avgCriticalMs,
        avgOtherMs: u.avgOtherMs,
        rushedCritical: u.rushedCritical.length,
        fastMistakes: u.fastMistakes.length,
        slowEasy: u.slowEasy.length,
      });
    }
    return {
      games: perGame.length,
      avgCriticalMs: avg(crit),
      avgOtherMs: avg(other),
      criticalMoves,
      rushedCritical: perGame.reduce((s, g) => s + g.rushedCritical, 0),
      mistakes,
      fastMistakes: perGame.reduce((s, g) => s + g.fastMistakes, 0),
      slowEasy: perGame.reduce((s, g) => s + g.slowEasy, 0),
      perGame: perGame.slice(0, 10),
    };
  });
}
