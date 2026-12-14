import type { Role } from 'chessops/types';
import type { MoveAssessment } from './classify.js';

/** Turns engine/board evidence into words. Replaceable (e.g. by a local model) later. */
export interface ExplanationProvider {
  explain(a: MoveAssessment): string;
}

const article = (role: Role) => (role === 'king' ? 'the king' : `a ${role}`);
const line = (moves: string[], n = 5) => moves.slice(0, n).join(' ');
/** Fork targets in reading order: the king first, then by value. */
const targetList = (targets: Role[]) =>
  [...targets]
    .sort((x, y) => (y === 'king' ? 1 : 0) - (x === 'king' ? 1 : 0))
    .map(article)
    .join(' and ');
const mateText = (n: number) => (n === 1 ? 'mate in one' : `mate in ${n}`);

/**
 * Deterministic, template-based explanations. Every sentence states only what the
 * evidence shows; when there is no clear reason, it says so instead of inventing one.
 */
export const templateExplanations: ExplanationProvider = {
  explain(a) {
    const best = `Stockfish's choice was ${a.bestSan} (${line(a.bestLine)}).`;
    const e = a.evidence;
    switch (e.kind) {
      case 'missed_mate':
        return `You had a forced ${mateText(e.mateIn)}: ${line(a.bestLine, e.mateIn * 2)}. You played ${a.playedSan} instead.`;
      case 'allowed_mate':
        return `After ${a.playedSan}, your opponent has a forced ${mateText(e.mateIn)}: ${line(e.line, e.mateIn * 2)}. ${best}`;
      case 'missed_threat': {
        const cause =
          e.createdByLastMove && a.prevMoveSan
            ? `Your opponent's last move, ${a.prevMoveSan}, attacked your ${e.piece} on ${e.square}`
            : `Your ${e.piece} on ${e.square} was under attack by ${article(e.attacker)} on ${e.attackerSquare}`;
        return `${cause}. ${a.playedSan} didn't deal with the threat, and ${e.replySan} wins material. ${best}`;
      }
      case 'hanging_piece':
        return e.movedPiece
          ? `${a.playedSan} put your ${e.piece} on ${e.square}, where it isn't safe: ${e.replySan} wins material. ${best}`
          : `After ${a.playedSan}, your ${e.piece} on ${e.square} is left without enough protection: ${e.replySan} wins material. ${best}`;
      case 'missed_capture':
        return `${a.bestSan} would have won ${article(e.piece)} on ${e.square}${e.gain >= 3 ? '' : ' (a material gain)'}. You played ${a.playedSan} instead.`;
      case 'missed_tactic':
        if (e.motif === 'fork' && e.motifSan === a.bestSan)
          return `${a.bestSan} was a fork, attacking ${targetList(e.targets)} at once. The line ${line(a.bestLine)} wins material.`;
        return e.motif === 'fork'
          ? `${a.bestSan} sets up ${e.motifSan}, a fork attacking ${targetList(e.targets)} at once: ${line(a.bestLine)} wins material.`
          : `There was a forcing way to win material: ${line(a.bestLine)}. You played ${a.playedSan} instead.`;
      case 'allowed_tactic': {
        const opening = `After ${a.playedSan}, your opponent has a tactic`;
        const what =
          e.motifSan !== null
            ? `${opening}: ${e.motifSan} forks ${targetList(e.targets)}`
            : `${opening} that wins material`;
        return `${what} (${line(e.line, 6)}). Before moving, check what your move allows: checks, captures and attacks. ${best}`;
      }
      case 'missed_trade': {
        const why = e.winning
          ? ' You were ahead, and trading pieces when ahead makes the advantage easier to convert.'
          : '';
        return `${a.bestSan} was a trade: it takes ${article(e.piece)} on ${e.square}, and the material stays level.${why} ${a.playedSan} lost ground instead. ${best}`;
      }
      case 'missed_win':
        return `You were clearly better here, but ${a.playedSan} let much of the advantage slip. ${best}`;
      case 'unclassified':
        return `${a.playedSan} was a positional ${a.severity}: no piece was lost and no tactic was missed, but the position got clearly worse. ${best}`;
    }
  },
};
