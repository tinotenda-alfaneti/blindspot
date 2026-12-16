import type { Role } from 'chessops/types';
import { makeSanAndPlay } from 'chessops/san';
import { legalMoves, mateInOne } from './feedback.js';
import { hangingPieces, see } from './material.js';
import { positionFromFen } from './position.js';

/**
 * The CCTV routine (Checks, Captures, Threats, Vulnerabilities) run on a position from the
 * board alone, as a hint: it says what to look at without naming the move.
 */
export interface CctvScan {
  /** Checking moves available. */
  checks: number;
  /** Captures available, and how many of them win material after recaptures. */
  captures: number;
  winningCaptures: number;
  /** Your pieces the opponent could win material from now. */
  threatened: { role: Role; square: string }[];
  /** The opponent would mate in one if it were their move. */
  mateThreat: boolean;
}

/** The same position with the other side to move (null when that isn't legal, e.g. in check). */
export function passTurn(fen: string): string | null {
  const parts = fen.split(' ');
  if (parts.length < 4) return null;
  parts[1] = parts[1] === 'w' ? 'b' : 'w';
  parts[3] = '-';
  try {
    positionFromFen(parts.join(' '));
    return parts.join(' ');
  } catch {
    return null;
  }
}

export function cctvScan(fen: string): CctvScan {
  const pos = positionFromFen(fen);
  const side = pos.turn;
  let checks = 0;
  let captures = 0;
  const winning = new Set<number>();
  for (const m of legalMoves(pos)) {
    if (!('from' in m)) continue;
    const next = pos.clone();
    const san = makeSanAndPlay(next, m);
    if (san.includes('+') || san.includes('#')) checks++;
    if (pos.board.has(m.to) && pos.board.getColor(m.to) !== side) {
      captures++;
      if (see(pos.board, m.to, side) >= 1) winning.add(m.to);
    }
  }
  const passed = passTurn(fen);
  return {
    checks,
    captures,
    winningCaptures: winning.size,
    threatened: hangingPieces(pos.board, side).map((h) => ({ role: h.role, square: h.square })),
    mateThreat: passed !== null && mateInOne(positionFromFen(passed)) !== null,
  };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The scan as four short lines, one per CCTV letter. */
export function cctvScanLines(s: CctvScan): { letter: string; text: string }[] {
  const threats: string[] = [];
  if (s.mateThreat) threats.push('they threaten mate in one');
  for (const t of s.threatened) threats.push(`your ${t.role} on ${t.square} can be won`);
  return [
    { letter: 'Checks', text: s.checks ? plural(s.checks, 'check') : 'none' },
    {
      letter: 'Captures',
      text: s.captures
        ? `${plural(s.captures, 'capture')}, ${s.winningCaptures} winning material`
        : 'none',
    },
    { letter: 'Threats', text: threats.length ? threats.join('; ') : 'nothing of yours is loose' },
    { letter: 'Vulnerabilities', text: 'what does your move leave undefended?' },
  ];
}
