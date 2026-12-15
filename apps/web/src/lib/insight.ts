import type { AnalyticsOverview, TrendBucket } from '@blindspot/api-contracts';

const PHRASE: Record<string, string> = {
  missed_threat: 'missed what your opponent was threatening',
  allowed_mate: 'allowed a forced checkmate',
  hanging_piece: 'left a piece where it could be won',
  missed_capture: 'missed a free capture',
  missed_tactic: 'missed a tactic that won material',
  missed_mate: 'missed a forced checkmate',
  missed_win: 'let a winning position slip',
  allowed_tactic: 'walked into a tactic',
  missed_trade: 'missed a good trade',
  endgame_technique: 'misplayed an endgame',
  king_safety: "weakened your own king's cover",
};

export function insightText(i: NonNullable<AnalyticsOverview['insight']>): string {
  const what = PHRASE[i.category] ?? `made "${i.category}" mistakes`;
  const due = i.due > 0 ? ` ${i.due} related exercise${i.due === 1 ? ' is' : 's are'} due.` : '';
  return `In ${i.gamesWith} of your last ${i.ofGames} analysed games you ${what}.${due}`;
}

/** One-line reading of a trend: compares the first and latest group of 10 games. */
export function trendTakeaway(
  trends: TrendBucket[],
  key: keyof Pick<TrendBucket, 'blunders' | 'missedTactics' | 'missedThreats' | 'hangingPieces'>,
): string {
  const full = trends.filter((t) => t[key] !== null);
  if (full.length < 2) return 'Needs at least two groups of games to show a trend.';
  const a = full[0]![key]!;
  const b = full.at(-1)![key]!;
  if (Math.abs(a - b) < 0.05) return `Steady at about ${b.toFixed(1)} per game.`;
  return `${b < a ? 'Down' : 'Up'} from ${a.toFixed(1)} to ${b.toFixed(1)} per game${b < a ? ' 👍' : ''}.`;
}
