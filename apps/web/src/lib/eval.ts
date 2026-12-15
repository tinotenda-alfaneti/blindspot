import type { EngineLineDto, PositionEvalDto } from '@blindspot/api-contracts';
import { lineWin } from '@blindspot/chess-domain';

/** Evaluation from White's point of view, as players write it: +0.8, -2.3, #3, #-2. */
export function formatEval(line: Pick<EngineLineDto, 'cp' | 'mate'> | undefined): string {
  if (!line) return '';
  if (line.mate !== null) return `#${line.mate}`;
  const pawns = (line.cp ?? 0) / 100;
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

/** White's winning chances (0–100) for a stored position evaluation. */
export function whiteWin(ev: PositionEvalDto | undefined, fen: string): number | null {
  if (!ev) return null;
  if (ev.terminal === 'stalemate') return 50;
  if (ev.terminal === 'checkmate') return fen.split(' ')[1] === 'w' ? 0 : 100;
  const best = ev.lines[0];
  return best ? lineWin(best, 'white') : null;
}

export function formatEvalForPosition(ev: PositionEvalDto | undefined): string {
  if (!ev) return '';
  if (ev.terminal === 'checkmate') return 'Checkmate';
  if (ev.terminal === 'stalemate') return 'Stalemate';
  return formatEval(ev.lines[0]);
}
