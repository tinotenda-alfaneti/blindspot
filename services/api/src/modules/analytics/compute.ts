import {
  baseTimeMs,
  CCTV_LETTERS,
  cctvLetter,
  gamePhase,
  PIECE_NAMES,
  pieceOfSan,
  type Phase,
  type TimeClass,
} from '@chesslab/chess-domain';
import type { AnalyticsOverview, TrendBucket } from '@chesslab/api-contracts';

export interface AGame {
  id: string;
  date: Date;
  result: string;
  playerColor: 'white' | 'black';
  opening: string | null;
  timeControl: string | null;
  /** "White vs Black - ddmmyy". */
  name: string;
  analysed: boolean;
}
export interface AMistake {
  gameId: string;
  ply: number;
  category: string;
  severity: 'inaccuracy' | 'mistake' | 'blunder';
  fenBefore: string;
  clockMs: number | null;
  playedSan: string;
  bestSan: string;
  explanation: string;
}
/** A position after one of the player's moves (for time-pressure and phase stats). */
export interface APlayerMove {
  gameId: string;
  ply: number;
  fen: string;
  clockMs: number | null;
  moveSan: string | null;
}
export interface AAttempt {
  createdAt: Date;
  grade: 'best' | 'acceptable' | 'incorrect';
  attemptNumber: number;
  category: string;
}
/** A Checks, Captures, Threats, Vulnerabilities run (version 2 attempts only). */
export interface ACctvAttempt {
  createdAt: Date;
  checksOk: boolean;
  capturesOk: boolean;
  threatsOk: boolean;
  safeMove: boolean;
  vulnAware: boolean;
  timeMs: number;
}
export const CCTV_WINDOW = 20;
const CCTV_STEPS = [
  ['checks', 'checksOk'],
  ['captures', 'capturesOk'],
  ['threats', 'threatsOk'],
  ['safeMove', 'safeMove'],
  ['vulnAware', 'vulnAware'],
] as const;

export interface AnalyticsInput {
  now: Date;
  /** Time classes counted, and how many games were left out because of theirs. */
  timeClasses: string[];
  excludedGames: number;
  games: AGame[];
  pendingAnalyses: number;
  mistakes: AMistake[];
  playerMoves: APlayerMove[];
  attempts: AAttempt[];
  exercises: { category: string; due: boolean }[];
  cctv: ACctvAttempt[];
}

export const TACTIC_CATEGORIES = ['missed_tactic', 'missed_capture', 'missed_mate'];
export const THREAT_CATEGORIES = ['missed_threat', 'allowed_mate', 'allowed_tactic'];
const SERIOUS = (m: AMistake) => m.severity !== 'inaccuracy';
const LOW_CLOCK_FRACTION = 0.1;
const DAY = 86_400_000;

const ratio = (n: number, d: number) => (d > 0 ? n / d : null);
const round = (v: number | null, dp = 2) =>
  v === null ? null : Math.round(v * 10 ** dp) / 10 ** dp;

export function points(g: Pick<AGame, 'result' | 'playerColor'>): number | null {
  if (g.result === '1/2-1/2') return 0.5;
  if (g.result === '1-0') return g.playerColor === 'white' ? 1 : 0;
  if (g.result === '0-1') return g.playerColor === 'black' ? 1 : 0;
  return null;
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

export function computeOverview(input: AnalyticsInput): AnalyticsOverview {
  const { games, mistakes, attempts } = input;
  const analysed = games
    .filter((g) => g.analysed)
    .sort((a, b) => a.date.getTime() - b.date.getTime());
  const analysedIds = new Set(analysed.map((g) => g.id));
  const gm = mistakes.filter((m) => analysedIds.has(m.gameId));
  const byGame = new Map<string, AMistake[]>();
  for (const m of gm) byGame.set(m.gameId, [...(byGame.get(m.gameId) ?? []), m]);
  const inGame = (id: string) => byGame.get(id) ?? [];

  // Trends per 10 analysed games, counted back from the newest so the latest bucket
  // is always a full 10 (any leftover games form the oldest bucket).
  const trends: TrendBucket[] = [];
  const firstSize = analysed.length % 10 || 10;
  for (let i = 0; i < analysed.length; i = i === 0 ? firstSize : i + 10) {
    const chunk = analysed.slice(i, i === 0 ? firstSize : i + 10);
    const ms = chunk.flatMap((g) => inGame(g.id));
    const per = (pred: (m: AMistake) => boolean) =>
      round(ratio(ms.filter(pred).length, chunk.length));
    trends.push({
      from: chunk[0]?.date.toISOString() ?? null,
      to: chunk.at(-1)?.date.toISOString() ?? null,
      games: chunk.length,
      blunders: per((m) => m.severity === 'blunder'),
      missedTactics: per((m) => TACTIC_CATEGORIES.includes(m.category)),
      missedThreats: per((m) => THREAT_CATEGORIES.includes(m.category)),
      hangingPieces: per((m) => m.category === 'hanging_piece'),
    });
  }

  // Mistakes by category (serious ones), and in how many games each appears.
  const cats = new Map<string, { count: number; games: Set<string> }>();
  for (const m of gm.filter(SERIOUS)) {
    const c = cats.get(m.category) ?? { count: 0, games: new Set<string>() };
    c.count++;
    c.games.add(m.gameId);
    cats.set(m.category, c);
  }
  const mistakesByCategory = [...cats]
    .map(([category, c]) => ({ category, count: c.count, games: c.games.size }))
    .sort((a, b) => b.count - a.count);

  // Recurring mistake rate before vs after training started on a category.
  const firstTrained = new Map<string, Date>();
  for (const a of [...attempts].sort((x, y) => x.createdAt.getTime() - y.createdAt.getTime())) {
    if (!firstTrained.has(a.category)) firstTrained.set(a.category, a.createdAt);
  }
  const recurring = [...firstTrained].map(([category, start]) => {
    const before = analysed.filter((g) => g.date < start);
    const after = analysed.filter((g) => g.date >= start);
    const occ = (gs: AGame[]) =>
      gs.flatMap((g) => inGame(g.id)).filter((m) => m.category === category && SERIOUS(m)).length;
    return {
      category,
      trainingStarted: start.toISOString(),
      before: round(ratio(occ(before), before.length)),
      after: round(ratio(occ(after), after.length)),
      gamesBefore: before.length,
      gamesAfter: after.length,
    };
  });

  // Exercise accuracy per category, and first-try vs review (unfamiliar vs familiar).
  const correct = (a: AAttempt) => a.grade !== 'incorrect';
  const accByCat = new Map<string, AAttempt[]>();
  for (const a of attempts) accByCat.set(a.category, [...(accByCat.get(a.category) ?? []), a]);
  const exerciseAccuracy = [...accByCat]
    .map(([category, as]) => ({
      category,
      attempts: as.length,
      accuracy: round(as.filter(correct).length / as.length)!,
    }))
    .sort((a, b) => a.accuracy - b.accuracy);
  const acc = (as: AAttempt[]) => ({
    attempts: as.length,
    accuracy: round(ratio(as.filter(correct).length, as.length)),
  });

  // Openings: score and serious mistakes in the first 15 moves.
  const openingMap = new Map<string, AGame[]>();
  for (const g of games) {
    const key = g.opening ?? 'Unknown opening';
    openingMap.set(key, [...(openingMap.get(key) ?? []), g]);
  }
  const openings = [...openingMap]
    .map(([name, gs]) => {
      const scored = gs.map(points).filter((p): p is number => p !== null);
      const an = gs.filter((g) => analysedIds.has(g.id));
      const early = an.flatMap((g) => inGame(g.id)).filter((m) => m.ply <= 30 && SERIOUS(m)).length;
      return {
        name,
        games: gs.length,
        score: round(scored.length ? scored.reduce((a, b) => a + b, 0) / scored.length : 0)!,
        earlyMistakes: round(ratio(early, an.length)),
      };
    })
    .sort((a, b) => b.games - a.games)
    .slice(0, 8);

  // Pieces: which piece you were moving when it went wrong (per 100 moves with it),
  // and which piece the better move belonged to.
  const pieceMoves = new Map<string, number>();
  for (const p of input.playerMoves) {
    if (!analysedIds.has(p.gameId)) continue;
    const piece = pieceOfSan(p.moveSan);
    if (piece) pieceMoves.set(piece, (pieceMoves.get(piece) ?? 0) + 1);
  }
  const serious = gm.filter(SERIOUS);
  const pieces = PIECE_NAMES.map((piece) => {
    const made = serious.filter((m) => pieceOfSan(m.playedSan) === piece);
    const moves = pieceMoves.get(piece) ?? 0;
    return {
      piece,
      moves,
      mistakes: made.length,
      blunders: made.filter((m) => m.severity === 'blunder').length,
      rate: round(ratio(made.length * 100, moves), 1),
      missed: serious.filter((m) => pieceOfSan(m.bestSan) === piece).length,
    };
  });

  // Phases and endgames.
  const phaseCount: Record<Phase, number> = { opening: 0, middlegame: 0, endgame: 0 };
  for (const m of gm.filter(SERIOUS)) phaseCount[gamePhase(m.fenBefore)]++;
  const endgameGames = new Set(
    input.playerMoves
      .filter((p) => analysedIds.has(p.gameId) && gamePhase(p.fen) === 'endgame')
      .map((p) => p.gameId),
  );
  const egGames = analysed.filter((g) => endgameGames.has(g.id));
  const egScores = egGames.map(points).filter((p): p is number => p !== null);
  const egMistakes = gm.filter(
    (m) => endgameGames.has(m.gameId) && SERIOUS(m) && gamePhase(m.fenBefore) === 'endgame',
  );

  // Time pressure: serious mistakes per 100 moves with <10% of the base time left vs otherwise.
  const base = new Map(games.map((g) => [g.id, baseTimeMs(g.timeControl)]));
  const lowClock = (gameId: string, clock: number | null) => {
    const b = base.get(gameId);
    return b && clock !== null ? clock < b * LOW_CLOCK_FRACTION : null;
  };
  let lowMoves = 0;
  let normalMoves = 0;
  for (const p of input.playerMoves) {
    if (!analysedIds.has(p.gameId)) continue;
    const low = lowClock(p.gameId, p.clockMs);
    if (low === true) lowMoves++;
    else if (low === false) normalMoves++;
  }
  let lowMistakes = 0;
  let normalMistakes = 0;
  for (const m of gm.filter(SERIOUS)) {
    const low = lowClock(m.gameId, m.clockMs);
    if (low === true) lowMistakes++;
    else if (low === false) normalMistakes++;
  }
  const per100 = (n: number, d: number) => round(ratio(n * 100, d), 1);

  // Review consistency over the last 14 days.
  const counts = new Map<string, number>();
  for (const a of attempts)
    counts.set(isoDay(a.createdAt), (counts.get(isoDay(a.createdAt)) ?? 0) + 1);
  const days = Array.from({ length: 14 }, (_, i) => {
    const date = isoDay(new Date(input.now.getTime() - (13 - i) * DAY));
    return { date, attempts: counts.get(date) ?? 0 };
  });
  let streak = 0;
  for (let i = days.length - 1; i >= 0; i--) {
    if (days[i]!.attempts > 0) streak++;
    else if (i === days.length - 1)
      continue; // Today not done yet doesn't break the streak.
    else break;
  }

  // One actionable insight: the most widespread classified problem in the last 10 games.
  const last10 = analysed.slice(-10);
  let insight: AnalyticsOverview['insight'] = null;
  if (last10.length >= 3) {
    const tally = new Map<string, number>();
    for (const g of last10) {
      for (const c of new Set(
        inGame(g.id)
          .filter(SERIOUS)
          .map((m) => m.category),
      )) {
        if (c !== 'unclassified') tally.set(c, (tally.get(c) ?? 0) + 1);
      }
    }
    const top = [...tally].sort((a, b) => b[1] - a[1])[0];
    if (top && top[1] >= 2) {
      insight = {
        category: top[0],
        gamesWith: top[1],
        ofGames: last10.length,
        due: input.exercises.filter((e) => e.category === top[0] && e.due).length,
      };
    }
  }

  const gameById = new Map(games.map((g) => [g.id, g]));
  // CCTV: per-step success over the most recent attempts (null steps are not applicable).
  const recentCctv = [...input.cctv]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, CCTV_WINDOW);
  const cctvSteps = CCTV_STEPS.map(([step, field]) => ({
    step,
    n: recentCctv.length,
    rate: round(ratio(recentCctv.filter((a) => a[field]).length, recentCctv.length)),
  }));
  const avgTimeMs = recentCctv.length
    ? Math.round(recentCctv.reduce((a, c) => a + c.timeMs, 0) / recentCctv.length)
    : null;

  // CCTV in your games: which step each mistake shows was skipped.
  const letterOf = (m: AMistake) => cctvLetter(m.category, m.bestSan);
  const lettersPerGame = (gs: AGame[]) =>
    new Map(
      CCTV_LETTERS.map((l) => [
        l,
        round(
          ratio(
            gs.flatMap((g) => inGame(g.id)).filter((m) => SERIOUS(m) && letterOf(m) === l).length,
            gs.length,
          ),
        ),
      ]),
    );
  const recentTen = lettersPerGame(analysed.slice(-10));
  const previousTen = lettersPerGame(analysed.slice(-20, -10));
  const cctvInGames = CCTV_LETTERS.map((letter) => ({
    letter,
    recent: recentTen.get(letter) ?? null,
    previous: previousTen.get(letter) ?? null,
    total: gm.filter((m) => SERIOUS(m) && letterOf(m) === letter).length,
  }));

  // The newest game, for the play-one, review-one habit.
  const newest = [...games].sort((a, b) => b.date.getTime() - a.date.getTime())[0];
  let lastGame: AnalyticsOverview['lastGame'] = null;
  if (newest) {
    const ms = inGame(newest.id).filter(SERIOUS);
    const p = points(newest);
    lastGame = {
      gameId: newest.id,
      gameName: newest.name,
      result: p === null ? 'unknown' : p === 1 ? 'win' : p === 0 ? 'loss' : 'draw',
      analysed: analysedIds.has(newest.id),
      letters: Object.fromEntries(
        CCTV_LETTERS.map((l) => [l, ms.filter((m) => letterOf(m) === l).length]),
      ) as Record<(typeof CCTV_LETTERS)[number], number>,
      other: ms.filter((m) => letterOf(m) === null).length,
    };
  }

  const recentMistakes = [...gm]
    .filter(SERIOUS)
    .sort(
      (a, b) =>
        (gameById.get(b.gameId)?.date.getTime() ?? 0) -
          (gameById.get(a.gameId)?.date.getTime() ?? 0) || a.ply - b.ply,
    )
    .slice(0, 5)
    .map((m) => ({
      gameId: m.gameId,
      ply: m.ply,
      category: m.category,
      severity: m.severity,
      playedSan: m.playedSan,
      explanation: m.explanation,
      gameName: gameById.get(m.gameId)?.name ?? '?',
      playedAt: gameById.get(m.gameId)?.date.toISOString() ?? null,
    }));

  return {
    scope: {
      timeClasses: input.timeClasses as TimeClass[],
      excludedGames: input.excludedGames,
    },
    games: {
      total: games.length,
      analysed: analysed.length,
      pendingAnalyses: input.pendingAnalyses,
    },
    training: {
      exercises: input.exercises.length,
      due: input.exercises.filter((e) => e.due).length,
      attempts: attempts.length,
      accuracy: round(ratio(attempts.filter(correct).length, attempts.length)),
    },
    trends,
    mistakesByCategory,
    recurring,
    exerciseAccuracy,
    familiarity: {
      firstTry: acc(attempts.filter((a) => a.attemptNumber === 1)),
      review: acc(attempts.filter((a) => a.attemptNumber > 1)),
    },
    openings,
    pieces,
    phases: (['opening', 'middlegame', 'endgame'] as const).map((phase) => ({
      phase,
      mistakes: phaseCount[phase],
    })),
    endgame: {
      games: egGames.length,
      score: round(
        ratio(
          egScores.reduce((a, b) => a + b, 0),
          egScores.length,
        ),
      ),
      mistakesPerGame: round(ratio(egMistakes.length, egGames.length)),
    },
    timePressure: {
      lowClockMoves: lowMoves,
      lowClockRate: per100(lowMistakes, lowMoves),
      normalMoves,
      normalRate: per100(normalMistakes, normalMoves),
    },
    consistency: { days, streak },
    cctv: { attempts: input.cctv.length, window: CCTV_WINDOW, steps: cctvSteps, avgTimeMs },
    cctvInGames,
    lastGame,
    insight,
    recentMistakes,
  };
}
