import type { GameSummary } from '@blindspot/api-contracts';
import { gameName } from '@blindspot/chess-domain';

export type Outcome = 'win' | 'loss' | 'draw' | 'unknown';

/** Result from the user's point of view, when we know which side they played. */
export function outcomeFor(g: Pick<GameSummary, 'result' | 'playerColor'>): Outcome {
  if (g.result === '1/2-1/2') return 'draw';
  if (!g.playerColor || (g.result !== '1-0' && g.result !== '0-1')) return 'unknown';
  const whiteWon = g.result === '1-0';
  return whiteWon === (g.playerColor === 'white') ? 'win' : 'loss';
}

/** "White vs Black - ddmmyy": how a game is named everywhere. */
export const nameOf = (
  g: Pick<GameSummary, 'white' | 'black' | 'playedAt' | 'playerColor'>,
): string => gameName(g.white, g.black, g.playedAt, g.playerColor);

export function formatDate(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}
