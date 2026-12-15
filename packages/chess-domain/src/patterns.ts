import { pieceOfSan } from './pieces.js';

/**
 * The specific pattern behind a mistake, from its stored evidence: which piece, and how.
 * Lets advice say "you left your knight where it could be taken" instead of only
 * "hanging piece". Text reads after "you", e.g. "Most often you {text}".
 */
export interface MistakePattern {
  /** Groups mistakes that are the same pattern. */
  key: string;
  text: string;
  /** One habit that prevents it. */
  tip: string;
}

const TIP_OPPONENT =
  'Before each move, look at every check, capture and threat your opponent would have after it.';
const TIP_ATTACKED = 'After each move of your opponent, ask: what does it attack?';
const TIP_SAFE = 'Before you let go of a piece, check that it is protected or cannot be taken.';
const TIP_OWN = 'Every move, look for your own checks, captures and threats first.';

const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

/** The opponent's piece that started the tactic (the first move of its line). */
function starterOf(line: unknown): string | null {
  const san = Array.isArray(line) ? str(line[0]) : null;
  return san ? pieceOfSan(san) : null;
}

export function mistakePattern(
  category: string,
  evidence: Record<string, unknown> = {},
): MistakePattern | null {
  const piece = str(evidence.piece);
  switch (category) {
    case 'hanging_piece':
      return piece
        ? {
            key: `hanging:${piece}`,
            text: `left your ${piece} where it could be taken`,
            tip: TIP_SAFE,
          }
        : null;
    case 'missed_threat':
      return piece
        ? {
            key: `threat:${piece}`,
            text: `missed that your ${piece} was under attack`,
            tip: TIP_ATTACKED,
          }
        : null;
    case 'allowed_tactic': {
      if (str(evidence.motifSan))
        return { key: 'allowed:fork', text: 'walked into a fork', tip: TIP_OPPONENT };
      const by = starterOf(evidence.line);
      return by
        ? {
            key: `allowed:${by}`,
            text: `missed what your opponent's ${by} could do`,
            tip:
              by === 'knight'
                ? 'Before each move, check every square the knights can jump to next: knight forks and attacks are easy to miss.'
                : TIP_OPPONENT,
          }
        : null;
    }
    case 'allowed_mate':
      return { key: 'allowed_mate', text: 'allowed a forced checkmate', tip: TIP_OPPONENT };
    case 'missed_tactic':
      return evidence.motif === 'fork'
        ? { key: 'missed:fork', text: 'missed a fork', tip: TIP_OWN }
        : { key: 'missed:combo', text: 'missed a combination that wins material', tip: TIP_OWN };
    case 'missed_capture':
      return piece
        ? { key: `capture:${piece}`, text: `missed a chance to win a ${piece}`, tip: TIP_OWN }
        : null;
    case 'missed_mate':
      return { key: 'missed_mate', text: 'missed a forced checkmate', tip: TIP_OWN };
    case 'king_safety':
      return evidence.reason === 'king_walk'
        ? {
            key: 'king:walk',
            text: 'walked your king out with queens still on',
            tip: 'Keep your king tucked away while the queens are on the board.',
          }
        : {
            key: 'king:pawns',
            text: 'moved a pawn in front of your castled king',
            tip: 'Leave the pawns in front of your king alone unless you have a reason.',
          };
    case 'endgame_technique': {
      const theme = str(evidence.theme);
      const what =
        theme === 'passed_pawn'
          ? 'passed-pawn endings'
          : theme === 'rook'
            ? 'rook endings'
            : theme === 'king'
              ? 'endings where the king had to be active'
              : 'endgames';
      return {
        key: `endgame:${theme ?? 'other'}`,
        text: `misplayed ${what}`,
        tip: 'In the endgame, activate your king and push or stop passed pawns first.',
      };
    }
    case 'missed_trade':
      return {
        key: 'missed_trade',
        text: 'missed a trade that kept things simple',
        tip: 'When you are ahead, trade pieces (not pawns) to make the win easier.',
      };
    case 'missed_win':
      return {
        key: 'missed_win',
        text: 'let a winning position slip',
        tip: 'When you are winning, slow down and check your opponent’s replies before each move.',
      };
    default:
      return null;
  }
}
