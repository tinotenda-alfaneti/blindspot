import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import {
  countsForTimeClasses,
  DEFAULT_TIME_CLASSES,
  focusThemes,
  gameName,
  lichessThemeUrl,
  parseGame,
  playerRating,
  themeLabel,
  timeClass,
  type Side,
} from '@chesslab/chess-domain';
import {
  CreateGuessGameRequest,
  GuessResultRequest,
  LogActivityRequest,
  PLAN_KEYS,
  PlanTargetsPatch,
  type PlanKey,
  type GuessGameDetail,
  type GuessGameDto,
  type GuessListResponse,
  type PlanResponse,
  type RatingResponse,
  type TimeResponse,
} from '@chesslab/api-contracts';
import { LOCAL_USER_ID, type DB } from '@chesslab/db';
import { HttpError, notFound, validate } from '../../http.js';
import { getSettings } from '../settings/repository.js';
import { recentWeaknesses } from '../training/queue.js';
import { gameCoachData } from '../review/data.js';
import { completion, planTargets, weekStart, weeklyCounts } from './plan.js';

const iso = (d: Date) => d.toISOString().slice(0, 10);
const avg = (xs: number[]) =>
  xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null;

export async function coachRoutes(app: FastifyInstance, { db }: { db: DB }) {
  const userId = LOCAL_USER_ID;
  const scope = async () => (await getSettings(db, userId)).timeClasses ?? DEFAULT_TIME_CLASSES;

  // ---- Weekly plan ----

  app.get('/plan', async (): Promise<PlanResponse> => {
    const settings = await getSettings(db, userId);
    const timeClasses = settings.timeClasses ?? DEFAULT_TIME_CLASSES;
    const targets = planTargets(settings.plan);
    const now = new Date();
    const start = weekStart(now);
    const since = new Date(start.getTime() - 12 * 7 * 86_400_000);
    const [weeks, tally, recentGames, log] = await Promise.all([
      weeklyCounts(db, userId, since, timeClasses),
      recentWeaknesses(db, userId, timeClasses),
      db
        .selectFrom('games')
        .leftJoin('selfReviews', 'selfReviews.gameId', 'games.id')
        .select([
          'games.id',
          'games.white',
          'games.black',
          'games.playedAt',
          'games.playerColor',
          'games.timeControl',
          'selfReviews.submittedAt',
        ])
        .where('games.userId', '=', userId)
        .orderBy(sql`coalesce(games.played_at, games.imported_at)`, 'desc')
        .limit(30)
        .execute(),
      db
        .selectFrom('activityLog')
        .select([
          'id',
          'kind',
          'minutes',
          'note',
          sql<string>`to_char(day, 'YYYY-MM-DD')`.as('day'),
        ])
        .where('userId', '=', userId)
        .orderBy('day', 'desc')
        .orderBy('createdAt', 'desc')
        .limit(10)
        .execute(),
    ]);
    const done =
      weeks.get(iso(start)) ??
      (Object.fromEntries(PLAN_KEYS.map((k) => [k, 0])) as Record<PlanKey, number>);
    let streak = 0;
    for (let w = 1; w <= 12; w++) {
      const key = iso(new Date(start.getTime() - w * 7 * 86_400_000));
      const c = weeks.get(key);
      if (!c || completion(c, targets) < 0.75) break;
      streak++;
    }
    const themes = focusThemes(Object.fromEntries(tally.map((t) => [t.category, t.n])), 3);
    return {
      weekStart: iso(start),
      targets,
      done,
      streakWeeks: streak,
      focus: tally.slice(0, 3).map((t) => t.category),
      phoneThemes: themes.map((t) => ({ theme: t, label: themeLabel(t), url: lichessThemeUrl(t) })),
      toReview: recentGames
        .filter((g) => !g.submittedAt && countsForTimeClasses(g.timeControl, timeClasses))
        .slice(0, 5)
        .map((g) => ({
          gameId: g.id,
          gameName: gameName(g.white, g.black, g.playedAt, g.playerColor),
        })),
      log: log.map((a) => ({
        id: a.id,
        kind: a.kind as 'reading' | 'phone_puzzles',
        minutes: a.minutes,
        note: a.note,
        day: a.day,
      })),
    };
  });

  app.put('/plan/targets', async (req) => {
    const targets = validate(PlanTargetsPatch, req.body);
    const settings = await getSettings(db, userId);
    await db
      .updateTable('users')
      .set({ settings: JSON.stringify({ ...settings, plan: { ...settings.plan, ...targets } }) })
      .where('id', '=', userId)
      .execute();
    return { targets: planTargets({ ...settings.plan, ...targets }) };
  });

  app.post('/plan/log', async (req) => {
    const body = validate(LogActivityRequest, req.body);
    const row = await db
      .insertInto('activityLog')
      .values({
        userId,
        kind: body.kind,
        minutes: body.minutes,
        note: body.note ?? '',
        day: body.day ?? iso(new Date()),
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    return { id: row.id };
  });

  app.delete('/plan/log/:id', async (req) => {
    const { id } = req.params as { id: string };
    await db.deleteFrom('activityLog').where('id', '=', id).where('userId', '=', userId).execute();
    return { ok: true };
  });

  // ---- Rating line and training volume ----

  app.get('/analytics/rating', async (): Promise<RatingResponse> => {
    const games = await db
      .selectFrom('games')
      .select(['id', 'headers', 'playerColor', 'playedAt', 'source', 'timeControl'])
      .where('userId', '=', userId)
      .where('playedAt', 'is not', null)
      .orderBy('playedAt')
      .execute();
    const points = games.flatMap((g) => {
      const rating = playerRating(g.headers, g.playerColor);
      return rating && g.playedAt
        ? [
            {
              gameId: g.id,
              date: new Date(g.playedAt).toISOString(),
              source: g.source,
              timeClass: timeClass(g.timeControl),
              rating,
            },
          ]
        : [];
    });
    const since = weekStart(new Date(Date.now() - 25 * 7 * 86_400_000));
    const counts = await weeklyCounts(db, userId, since, await scope());
    const weeks: RatingResponse['weeks'] = [];
    for (let t = since.getTime(); t <= Date.now(); t += 7 * 86_400_000) {
      const w = iso(new Date(t));
      const c = counts.get(w);
      weeks.push({
        weekStart: w,
        games: c?.games ?? 0,
        exercises: c?.exercises ?? 0,
        puzzles: c?.puzzles ?? 0,
        cctv: c?.cctv ?? 0,
        playouts: c?.endgames ?? 0,
      });
    }
    return { points, weeks };
  });

  // ---- Clock use over recent analysed games ----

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

  // ---- Guess the move: study games (e.g. from a book) ----

  const dto = (g: {
    id: string;
    title: string;
    side: Side;
    total: number;
    bestMatched: number | null;
    lastMatched: number | null;
    attempts: number;
    updatedAt: Date;
  }): GuessGameDto => ({
    id: g.id,
    title: g.title,
    side: g.side,
    total: g.total,
    bestMatched: g.bestMatched,
    lastMatched: g.lastMatched,
    attempts: g.attempts,
    updatedAt: new Date(g.updatedAt).toISOString(),
  });

  app.get('/study', async (): Promise<GuessListResponse> => {
    const rows = await db
      .selectFrom('guessGames')
      .selectAll()
      .where('userId', '=', userId)
      .orderBy('updatedAt', 'desc')
      .execute();
    return { games: rows.map(dto) };
  });

  app.post('/study', async (req): Promise<GuessGameDto> => {
    const body = validate(CreateGuessGameRequest, req.body);
    const parsed = parseGame(body.pgn.trim());
    if (!parsed.ok) throw new HttpError(400, 'INVALID_PGN', parsed.error);
    const startWhite = parsed.game.startFen.split(' ')[1] === 'w';
    const moves = parsed.game.positions.length - 1;
    // Moves the player guesses: every move by their chosen side.
    const total =
      Math.floor(moves / 2) + (moves % 2 === 1 && startWhite === (body.side === 'white') ? 1 : 0);
    if (total < 1)
      throw new HttpError(400, 'INVALID_PGN', 'That side makes no moves in this game.');
    const row = await db
      .insertInto('guessGames')
      .values({ userId, title: body.title.trim(), pgn: body.pgn.trim(), side: body.side, total })
      .returningAll()
      .executeTakeFirstOrThrow();
    return dto(row);
  });

  app.get('/study/:id', async (req): Promise<GuessGameDetail> => {
    const { id } = req.params as { id: string };
    const row = await db
      .selectFrom('guessGames')
      .selectAll()
      .where('id', '=', id)
      .where('userId', '=', userId)
      .executeTakeFirst();
    if (!row) throw notFound('Study game');
    return { ...dto(row), pgn: row.pgn };
  });

  app.post('/study/:id/result', async (req): Promise<GuessGameDto> => {
    const { id } = req.params as { id: string };
    const { matched } = validate(GuessResultRequest, req.body);
    const row = await db
      .updateTable('guessGames')
      .set((eb) => ({
        lastMatched: matched,
        bestMatched: sql<number>`greatest(coalesce(best_matched, 0), ${matched})`,
        attempts: eb('attempts', '+', 1),
        updatedAt: new Date(),
      }))
      .where('id', '=', id)
      .where('userId', '=', userId)
      .returningAll()
      .executeTakeFirst();
    if (!row) throw notFound('Study game');
    return dto(row);
  });

  app.delete('/study/:id', async (req) => {
    const { id } = req.params as { id: string };
    await db.deleteFrom('guessGames').where('id', '=', id).where('userId', '=', userId).execute();
    return { ok: true };
  });
}
