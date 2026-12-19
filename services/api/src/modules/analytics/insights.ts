import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import {
  accuracyValue,
  addAccuracy,
  countsForTimeClasses,
  DEFAULT_TIME_CLASSES,
  emptyAccuracy,
  gameInsights,
  gameName,
  openingFamily,
  TACTIC_KINDS,
  type AccuracySum,
  type EndgameKind,
  type EngineLine,
  type GameInsights,
  type InsightMove,
  type Side,
  type TacticChance,
} from '@blindspot/chess-domain';
import type { InsightExample, InsightsResponse, InsightStat } from '@blindspot/api-contracts';
import { LOCAL_USER_ID, type DB } from '@blindspot/db';
import { getSettings } from '../settings/repository.js';
import { moveLabel, points } from './compute.js';
import { openingBook } from './opening-book.js';

/** The last this many games are compared with all of them. */
export const RECENT_GAMES = 10;
/** Win chances at or above this mean clearly better (about +1.7); the mirror is clearly worse. */
const BETTER = 65;
const WORSE = 35;
/** A move losing this much (win %) is a mistake or blunder. */
const MISTAKE_DROP = 20;
const EXAMPLES = 5;

export interface InsightGame {
  id: string;
  name: string;
  /** Newest first. */
  date: Date;
  result: string;
  playerColor: Side;
  opening: string | null;
  insights: GameInsights;
}

/** Two accumulators: all games and the most recent ones. */
interface Pair<T> {
  all: T;
  recent: T;
}

function accPair() {
  return { all: emptyAccuracy(), recent: emptyAccuracy() } satisfies Pair<AccuracySum>;
}
function addTo(p: Pair<AccuracySum>, v: number, recent: boolean) {
  addAccuracy(p.all, v);
  if (recent) addAccuracy(p.recent, v);
}
const accStat = (p: Pair<AccuracySum>): InsightStat => ({
  all: round(accuracyValue(p.all)),
  recent: round(accuracyValue(p.recent)),
  n: p.all.n,
});

interface Ratio {
  num: number;
  den: number;
}
const ratioPair = (): Pair<Ratio> => ({ all: { num: 0, den: 0 }, recent: { num: 0, den: 0 } });
const ratioStat = (p: Pair<Ratio>, scale = 1, n = p.all.den): InsightStat => ({
  all: p.all.den ? round((p.all.num / p.all.den) * scale, 3) : null,
  recent: p.recent.den ? round((p.recent.num / p.recent.den) * scale, 3) : null,
  n,
});

const round = (v: number | null, dp = 1) =>
  v === null ? null : Math.round(v * 10 ** dp) / 10 ** dp;

const example = (g: InsightGame, c: TacticChance): InsightExample => ({
  gameId: g.id,
  gameName: g.name,
  ply: c.ply,
  move: moveLabel(c.ply, c.bestSan),
});

const STRUCTURES = ['all', 'open', 'semi_open', 'closed'] as const;
const ENDGAME_KINDS: EndgameKind[] = ['pawn', 'rook', 'queen', 'minor', 'other'];

/** Aggregate per-game insights (newest game first) into the Insights tab. */
export function buildInsights(games: InsightGame[]): InsightsResponse {
  const recentIds = new Set(games.slice(0, RECENT_GAMES).map((g) => g.id));

  const phases = {
    overall: accPair(),
    opening: accPair(),
    middlegame: accPair(),
    endgame: accPair(),
  };
  const openingMistakes = ratioPair();
  const bookMoves = ratioPair();
  const leftFirst = ratioPair();
  const outOfBook = accPair();
  const outOfBookMistakes: InsightExample[] = [];
  const strategy = Object.fromEntries(
    STRUCTURES.map((s) => [
      s,
      {
        moves: 0,
        overall: accPair(),
        defending: accPair(),
        balanced: accPair(),
        pressing: accPair(),
        pawnMoves: accPair(),
        pieceMoves: accPair(),
      },
    ]),
  ) as Record<
    (typeof STRUCTURES)[number],
    { moves: number } & Record<
      'overall' | 'defending' | 'balanced' | 'pressing' | 'pawnMoves' | 'pieceMoves',
      Pair<AccuracySum>
    >
  >;
  const endgameKinds = new Map(ENDGAME_KINDS.map((k) => [k, accPair()]));
  const found = new Map(
    TACTIC_KINDS.map((k) => [k, { stat: ratioPair(), missed: [] as InsightExample[] }]),
  );
  const allowed = new Map(
    TACTIC_KINDS.map((k) => [k, { all: 0, recent: 0, examples: [] as InsightExample[] }]),
  );
  const openings = new Map<
    string,
    {
      name: string;
      color: Side;
      games: number;
      wins: number;
      draws: number;
      acc: AccuracySum;
      openingAcc: AccuracySum;
      book: Ratio;
      variations: Map<string, number>;
    }
  >();
  const fromPosition = {
    better: [] as { gameId: string; gameName: string; points: number }[],
    equal: [] as { gameId: string; gameName: string; points: number }[],
    worse: [] as { gameId: string; gameName: string; points: number }[],
  };

  for (const g of games) {
    const recent = recentIds.has(g.id);
    const gameAcc = emptyAccuracy();
    const openAcc = emptyAccuracy();
    let mistakesInOpening = 0;

    for (const m of g.insights.moves) {
      addAccuracy(gameAcc, m.accuracy);
      addTo(phases.overall, m.accuracy, recent);
      addTo(phases[m.phase], m.accuracy, recent);
      if (m.phase === 'opening') {
        addAccuracy(openAcc, m.accuracy);
        if (m.drop >= MISTAKE_DROP) mistakesInOpening++;
      }
      if (m.phase === 'middlegame') addStrategy(strategy, m, recent);
      if (m.endgame) addTo(endgameKinds.get(m.endgame)!, m.accuracy, recent);
    }
    openingMistakes.all.num += mistakesInOpening;
    openingMistakes.all.den++;
    if (recent) {
      openingMistakes.recent.num += mistakesInOpening;
      openingMistakes.recent.den++;
    }

    for (const c of g.insights.chances) {
      const f = found.get(c.kind)!;
      f.stat.all.den++;
      if (c.found) f.stat.all.num++;
      if (recent) {
        f.stat.recent.den++;
        if (c.found) f.stat.recent.num++;
      }
      if (!c.found && f.missed.length < EXAMPLES) f.missed.push(example(g, c));
    }
    for (const c of g.insights.allowed) {
      const a = allowed.get(c.kind)!;
      a.all++;
      if (recent) a.recent++;
      if (a.examples.length < EXAMPLES) a.examples.push(example(g, c));
    }

    const book = g.insights.book;
    if (book) {
      for (const [p, inc] of [
        [bookMoves.all, true],
        [bookMoves.recent, recent],
      ] as const) {
        if (!inc) continue;
        p.num += book.playerMoves;
        p.den++;
      }
      if (book.leftPly !== null) {
        const mine = book.leftBy === g.playerColor;
        leftFirst.all.den++;
        if (mine) leftFirst.all.num++;
        if (recent) {
          leftFirst.recent.den++;
          if (mine) leftFirst.recent.num++;
        }
        const m = mine ? g.insights.moves.find((x) => x.ply === book.leftPly) : undefined;
        if (m) {
          addTo(outOfBook, m.accuracy, recent);
          if (m.drop >= MISTAKE_DROP && outOfBookMistakes.length < EXAMPLES)
            outOfBookMistakes.push({
              gameId: g.id,
              gameName: g.name,
              ply: m.ply,
              move: moveLabel(m.ply, book.leftSan ?? '?'),
            });
        }
      }
    }

    const pts = points(g);
    if (g.opening && pts !== null) {
      const name = openingFamily(g.opening);
      // Lichess and Chess.com spell names differently ("Caro-Kann", "Caro Kann", "King's").
      const key = `${g.playerColor}:${name.toLowerCase().replace(/['’]/g, '').replace(/-/g, ' ')}`;
      const o =
        openings.get(key) ??
        openings
          .set(key, {
            name,
            color: g.playerColor,
            games: 0,
            wins: 0,
            draws: 0,
            acc: emptyAccuracy(),
            openingAcc: emptyAccuracy(),
            book: { num: 0, den: 0 },
            variations: new Map(),
          })
          .get(key)!;
      o.games++;
      if (pts === 1) o.wins++;
      if (pts === 0.5) o.draws++;
      for (const k of ['n', 'sum', 'inv'] as const) {
        o.acc[k] += gameAcc[k];
        o.openingAcc[k] += openAcc[k];
      }
      if (book) {
        o.book.num += book.playerMoves;
        o.book.den++;
        if (book.variation)
          o.variations.set(book.variation, (o.variations.get(book.variation) ?? 0) + 1);
      }
    }

    const entry = g.insights.endgameEntry;
    if (entry && pts !== null) {
      const from = entry.win >= BETTER ? 'better' : entry.win <= WORSE ? 'worse' : 'equal';
      fromPosition[from].push({ gameId: g.id, gameName: g.name, points: pts });
    }
  }

  const nGames = games.length;
  const nRecent = recentIds.size;
  const endgameAll = accPair();
  for (const p of endgameKinds.values()) {
    for (const k of ['n', 'sum', 'inv'] as const) {
      endgameAll.all[k] += p.all[k];
      endgameAll.recent[k] += p.recent[k];
    }
  }

  return {
    games: { analysed: nGames, recent: nRecent },
    phases: {
      overall: accStat(phases.overall),
      opening: accStat(phases.opening),
      middlegame: accStat(phases.middlegame),
      endgame: accStat(phases.endgame),
    },
    openings: {
      accuracy: accStat(phases.opening),
      mistakesPerGame: ratioStat(openingMistakes, 1, openingMistakes.all.num),
      bookMoves: ratioStat(bookMoves),
      leftFirst: ratioStat(leftFirst),
      outOfBookAccuracy: accStat(outOfBook),
      outOfBookMistakes,
      byOpening: [...openings.values()]
        .sort((a, b) => b.games - a.games || a.name.localeCompare(b.name))
        .map((o) => ({
          name: o.name,
          color: o.color,
          games: o.games,
          wins: o.wins,
          draws: o.draws,
          accuracy: round(accuracyValue(o.acc)),
          openingAccuracy: round(accuracyValue(o.openingAcc)),
          bookMoves: o.book.den ? round(o.book.num / o.book.den) : null,
          variation:
            [...o.variations.entries()].sort(
              (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
            )[0]?.[0] ?? null,
        })),
    },
    tactics: {
      found: TACTIC_KINDS.map((kind) => {
        const f = found.get(kind)!;
        return { kind, stat: ratioStat(f.stat), missed: f.missed };
      }).filter((r) => r.stat.n > 0),
      allowed: TACTIC_KINDS.map((kind) => {
        const a = allowed.get(kind)!;
        return {
          kind,
          stat: {
            all: nGames ? round((a.all / nGames) * 10) : null,
            recent: nRecent ? round((a.recent / nRecent) * 10) : null,
            n: a.all,
          },
          examples: a.examples,
        };
      }).filter((r) => r.stat.n > 0),
    },
    strategy: STRUCTURES.map((structure) => {
      const s = strategy[structure];
      return {
        structure,
        moves: s.moves,
        overall: accStat(s.overall),
        defending: accStat(s.defending),
        balanced: accStat(s.balanced),
        pressing: accStat(s.pressing),
        pawnMoves: accStat(s.pawnMoves),
        pieceMoves: accStat(s.pieceMoves),
      };
    }),
    endgames: {
      fromPosition: (['better', 'equal', 'worse'] as const).map((from) => {
        const list = fromPosition[from];
        return {
          from,
          games: list.length,
          wins: list.filter((x) => x.points === 1).length,
          draws: list.filter((x) => x.points === 0.5).length,
          losses: list.filter((x) => x.points === 0).length,
          list: list.slice(0, 10),
        };
      }),
      accuracy: accStat(endgameAll),
      byKind: ENDGAME_KINDS.map((kind) => ({
        kind,
        stat: accStat(endgameKinds.get(kind)!),
      })).filter((r) => r.stat.n > 0),
    },
  };
}

function addStrategy(
  strategy: Record<
    string,
    { moves: number } & Record<
      'overall' | 'defending' | 'balanced' | 'pressing' | 'pawnMoves' | 'pieceMoves',
      Pair<AccuracySum>
    >
  >,
  m: InsightMove,
  recent: boolean,
) {
  for (const key of ['all', m.structure]) {
    const s = strategy[key]!;
    s.moves++;
    addTo(s.overall, m.accuracy, recent);
    const side =
      m.winBefore >= BETTER ? 'pressing' : m.winBefore <= WORSE ? 'defending' : 'balanced';
    // Lost or won positions say little about strategy: a slip there barely moves the needle.
    if (m.winBefore > 5 && m.winBefore < 95) addTo(s[side], m.accuracy, recent);
    addTo(m.pawnMove ? s.pawnMoves : s.pieceMoves, m.accuracy, recent);
  }
}

/** Load the analysed games in scope with their positions and engine lines. */
export async function loadInsightGames(db: DB, userId: string): Promise<InsightGame[]> {
  const timeClasses = (await getSettings(db, userId)).timeClasses ?? DEFAULT_TIME_CLASSES;
  const rows = await db
    .selectFrom('games')
    .innerJoin(
      (eb) =>
        eb
          .selectFrom('analyses')
          .select([
            'gameId',
            sql<string>`(array_agg(id order by finished_at desc))[1]`.as('analysisId'),
          ])
          .where('status', '=', 'done')
          .groupBy('gameId')
          .as('a'),
      (join) => join.onRef('a.gameId', '=', 'games.id'),
    )
    .select([
      'games.id',
      'games.white',
      'games.black',
      'games.result',
      'games.playerColor',
      'games.opening',
      'games.timeControl',
      'a.analysisId',
      sql<Date>`coalesce(games.played_at, games.imported_at)`.as('date'),
    ])
    .where('games.userId', '=', userId)
    .where('games.playerColor', 'is not', null)
    .orderBy(sql`coalesce(games.played_at, games.imported_at)`, 'desc')
    .execute();
  const games = rows.filter((g) => countsForTimeClasses(g.timeControl, timeClasses));
  if (games.length === 0) return [];

  const [positions, evals] = await Promise.all([
    db
      .selectFrom('positions')
      .select(['gameId', 'ply', 'fen', 'moveUci', 'moveSan', 'positionKey'])
      .where(
        'gameId',
        'in',
        games.map((g) => g.id),
      )
      .orderBy('gameId')
      .orderBy('ply')
      .execute(),
    db
      .selectFrom('positionEvals')
      .select(['analysisId', 'ply', 'lines'])
      .where(
        'analysisId',
        'in',
        games.map((g) => g.analysisId),
      )
      .execute(),
  ]);
  const book = openingBook();
  const posBy = new Map<string, typeof positions>();
  for (const p of positions)
    (posBy.get(p.gameId) ?? posBy.set(p.gameId, []).get(p.gameId)!).push(p);
  const evalBy = new Map<string, Map<number, EngineLine[]>>();
  for (const e of evals)
    (evalBy.get(e.analysisId) ?? evalBy.set(e.analysisId, new Map()).get(e.analysisId)!).set(
      e.ply,
      e.lines,
    );

  return games.map((g) => ({
    id: g.id,
    name: gameName(g.white, g.black, g.date, g.playerColor),
    date: new Date(g.date),
    result: g.result,
    playerColor: g.playerColor!,
    opening: g.opening,
    insights: gameInsights({
      player: g.playerColor!,
      positions: posBy.get(g.id) ?? [],
      evals: evalBy.get(g.analysisId) ?? new Map(),
      book,
    }),
  }));
}

export async function insightsRoutes(app: FastifyInstance, { db }: { db: DB }) {
  app.get('/analytics/insights', async (): Promise<InsightsResponse> =>
    buildInsights(await loadInsightGames(db, LOCAL_USER_ID)),
  );
}
