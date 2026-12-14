/**
 * Learning pathways, as pure functions: recurring mistakes become learning needs, needs pick
 * resources (at most three at a time), and completed resources are checked for transfer:
 * does the weakness show up less often in later games?
 */
import { gamePhase } from '@chesslab/chess-domain';
import type {
  LearningNeedDto,
  LearningNeedKey,
  RecommendationDto,
  ResourceFile,
  ResourceStatus,
  TransferDto,
} from '@chesslab/api-contracts';

export interface NeedDef {
  key: LearningNeedKey;
  label: string;
  /** Mistake categories that signal this need. */
  categories: string[];
  /** Or: any serious mistake in this game phase. */
  phase?: 'endgame';
  /** Foundational first. */
  order: number;
}

export const NEEDS: NeedDef[] = [
  {
    key: 'hanging_pieces',
    label: 'Leaving pieces undefended',
    categories: ['hanging_piece'],
    order: 1,
  },
  {
    key: 'threat_recognition',
    label: "Seeing your opponent's threats",
    categories: ['missed_threat', 'allowed_mate', 'allowed_tactic', 'king_safety'],
    order: 2,
  },
  {
    key: 'tactics',
    label: 'Spotting tactics (forks, pins, captures)',
    categories: ['missed_tactic', 'missed_capture'],
    order: 3,
  },
  { key: 'checkmates', label: 'Finding checkmates', categories: ['missed_mate'], order: 3 },
  {
    key: 'endgames',
    label: 'Playing endgames',
    categories: ['endgame_technique'],
    phase: 'endgame',
    order: 4,
  },
  {
    key: 'converting',
    label: 'Converting a winning position',
    categories: ['missed_win', 'missed_trade'],
    order: 4,
  },
];

export const RECENT_GAMES = 10;
export const PERSISTENT_MIN_GAMES = 3;
export const MAX_RECOMMENDATIONS = 3;
const SEVERITY_WEIGHT = { inaccuracy: 0, mistake: 1, blunder: 2 } as const;

export interface PGame {
  id: string;
  date: Date;
  analysed: boolean;
}
export interface PMistake {
  gameId: string;
  category: string;
  severity: 'inaccuracy' | 'mistake' | 'blunder';
  fenBefore: string;
}
export interface PAttempt {
  createdAt: Date;
  grade: 'best' | 'acceptable' | 'incorrect';
  category: string;
}
export interface PStatus {
  resourceId: string;
  status: ResourceStatus;
  completedAt: Date | null;
}

const matches = (need: NeedDef, m: PMistake) =>
  m.severity !== 'inaccuracy' &&
  (need.categories.includes(m.category) ||
    (need.phase !== undefined && gamePhase(m.fenBefore) === need.phase));

function gamesWithNeed(need: NeedDef, games: PGame[], mistakes: PMistake[]) {
  const ids = new Set(games.map((g) => g.id));
  const hit = new Set<string>();
  let weight = 0;
  for (const m of mistakes) {
    if (!ids.has(m.gameId) || !matches(need, m)) continue;
    hit.add(m.gameId);
    weight += SEVERITY_WEIGHT[m.severity];
  }
  return { gamesWith: hit.size, weight };
}

const analysedByDate = (games: PGame[]) =>
  games.filter((g) => g.analysed).sort((a, b) => a.date.getTime() - b.date.getTime());

/** Needs over the most recent analysed games, strongest first. */
export function learningNeeds(games: PGame[], mistakes: PMistake[]): LearningNeedDto[] {
  const recent = analysedByDate(games).slice(-RECENT_GAMES);
  return NEEDS.map((need) => {
    const { gamesWith, weight } = gamesWithNeed(need, recent, mistakes);
    return {
      key: need.key,
      label: need.label,
      gamesWith,
      ofGames: recent.length,
      persistent: gamesWith >= PERSISTENT_MIN_GAMES,
      // How often (in games) matters most; how badly breaks ties.
      score: gamesWith * 2 + weight,
    };
  })
    .filter((n) => n.gamesWith > 0)
    .sort((a, b) => b.score - a.score);
}

const DIFFICULTY = { beginner: 0, intermediate: 1, advanced: 2 } as const;
const PRACTICE_TYPES = new Set(['puzzles', 'practice']);

/**
 * Up to three recommendations, one per persistent need (most frequent and costly first),
 * shown foundational first. A started resource stays recommended until it is finished;
 * completed and "not useful" resources are skipped.
 */
export function recommend(
  needs: LearningNeedDto[],
  catalogue: ResourceFile[],
  statuses: Map<string, ResourceStatus>,
  exercisesByCategory: Map<string, number>,
): RecommendationDto[] {
  const chosen = needs.filter((n) => n.persistent).slice(0, MAX_RECOMMENDATIONS);
  const order = new Map(NEEDS.map((n) => [n.key, n.order]));
  const recs: RecommendationDto[] = [];
  for (const need of chosen) {
    const def = NEEDS.find((n) => n.key === need.key)!;
    const candidates = catalogue
      .filter((r) => r.needs.includes(need.key))
      .filter((r) => !['completed', 'not_useful'].includes(statuses.get(r.id) ?? ''))
      .filter((r) => !recs.some((x) => x.resource.id === r.id))
      .sort(
        (a, b) =>
          Number(statuses.get(b.id) === 'started') - Number(statuses.get(a.id) === 'started') ||
          DIFFICULTY[a.difficulty] - DIFFICULTY[b.difficulty],
      );
    // Learn the idea from a coach first, then practise it.
    const learn = candidates.filter((r) => !PRACTICE_TYPES.has(r.type));
    const drills = candidates.filter((r) => PRACTICE_TYPES.has(r.type));
    const resource = learn[0] ?? drills[0];
    if (!resource) continue;
    const practice = drills.find((r) => r.id !== resource.id) ?? null;
    const exercises = def.categories.reduce((s, c) => s + (exercisesByCategory.get(c) ?? 0), 0);
    recs.push({
      need,
      resource,
      practice,
      status: statuses.get(resource.id) ?? null,
      struggling: `${need.label}: a mistake or blunder of this kind in ${need.gamesWith} of your last ${need.ofGames} analysed games.`,
      practiseNext: exercises
        ? `Then train the ${exercises} exercise${exercises === 1 ? '' : 's'} ChessLab made from these mistakes in your own games.`
        : 'Then keep playing and analysing games; ChessLab will make exercises from new mistakes.',
      exercisesAvailable: exercises,
    });
  }
  return recs.sort((a, b) => order.get(a.need.key)! - order.get(b.need.key)!);
}

function rate(need: NeedDef[], games: PGame[], mistakes: PMistake[]) {
  const hit = new Set<string>();
  for (const n of need) for (const id of gamesWithIds(n, games, mistakes)) hit.add(id);
  return {
    games: games.length,
    withNeed: hit.size,
    rate: games.length ? Math.round((hit.size / games.length) * 100) / 100 : null,
  };
}

function gamesWithIds(need: NeedDef, games: PGame[], mistakes: PMistake[]) {
  const ids = new Set(games.map((g) => g.id));
  return mistakes.filter((m) => ids.has(m.gameId) && matches(need, m)).map((m) => m.gameId);
}

/**
 * For each completed resource: how often its weakness appeared in the games before completing
 * it versus the games after, plus exercise accuracy on the same concept afterwards.
 */
export function transfer(
  catalogue: ResourceFile[],
  statuses: PStatus[],
  games: PGame[],
  mistakes: PMistake[],
  attempts: PAttempt[],
): TransferDto[] {
  const analysed = analysedByDate(games);
  const out: TransferDto[] = [];
  for (const s of statuses) {
    if (s.status !== 'completed' || !s.completedAt) continue;
    const resource = catalogue.find((r) => r.id === s.resourceId);
    if (!resource) continue;
    const needs = NEEDS.filter((n) => resource.needs.includes(n.key));
    const at = s.completedAt.getTime();
    const before = analysed.filter((g) => g.date.getTime() < at).slice(-RECENT_GAMES);
    const after = analysed.filter((g) => g.date.getTime() >= at).slice(0, RECENT_GAMES);
    const categories = new Set(needs.flatMap((n) => n.categories));
    const later = attempts.filter((a) => a.createdAt.getTime() >= at && categories.has(a.category));
    const good = later.filter((a) => a.grade !== 'incorrect').length;
    out.push({
      resource,
      completedAt: s.completedAt.toISOString(),
      before: rate(needs, before, mistakes),
      after: rate(needs, after, mistakes),
      exercisesAfter: {
        attempts: later.length,
        accuracy: later.length ? Math.round((good / later.length) * 100) / 100 : null,
      },
    });
  }
  return out;
}

/** Categories whose exercises should come up again when a resource is completed. */
export function categoriesFor(resource: ResourceFile): string[] {
  return NEEDS.filter((n) => resource.needs.includes(n.key)).flatMap((n) => n.categories);
}
