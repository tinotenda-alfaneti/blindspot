import type { GameSummary } from '@chesslab/api-contracts';

export type Outcome = 'win' | 'loss' | 'draw' | 'unknown';

/** Result from the user's point of view, when we know which side they played. */
export function outcomeFor(g: Pick<GameSummary, 'result' | 'playerColor'>): Outcome {
  if (g.result === '1/2-1/2') return 'draw';
  if (!g.playerColor || (g.result !== '1-0' && g.result !== '0-1')) return 'unknown';
  const whiteWon = g.result === '1-0';
  return whiteWon === (g.playerColor === 'white') ? 'win' : 'loss';
}

export function opponentOf(g: Pick<GameSummary, 'white' | 'black' | 'playerColor'>): string {
  if (g.playerColor === 'white') return g.black;
  if (g.playerColor === 'black') return g.white;
  return `${g.white} vs ${g.black}`;
}

export function formatDate(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}
