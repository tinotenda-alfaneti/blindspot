import { MOTIF_NAMES, type Motif } from './motifs.js';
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

const ALLOWED_TIP: Record<Motif, string> = {
  fork: 'Before each move, look for enemy checks or jumps that would hit two of your pieces at once.',
  pin: "Don't leave a piece in line with your king or queen where a bishop, rook or queen can pin it.",
  skewer:
    'Keep your king and queen off open lines where a long-range piece can attack them with something behind.',
  discovered_attack:
    "Watch the enemy's long-range pieces hidden behind their own pieces: when the front piece moves, the line opens.",
  discovered_check:
    "Watch the enemy's long-range pieces aimed at your king behind their own pieces: a discovered check wins whatever the front piece hits.",
  double_check:
    'When two enemy pieces can check your king together, only a king move helps: keep escape squares.',
  removing_defender:
    'If a piece is defended only once, ask what happens if that defender is taken.',
  overloaded: "Don't let one piece defend two things: give each target its own guard.",
  deflection:
    'Ask which of your pieces has a job (guarding a piece or a square), and whether a check or capture can pull it away.',
  attraction:
    'Before taking a sacrificed piece, look at where your piece will stand and what can hit it there.',
  interference:
    'Check whether an enemy piece dropped between your defender and its target cuts the defence.',
  clearance: 'Notice when an enemy piece moves with tempo to make room for another piece.',
  trapped_piece: 'Before sending a piece deep into enemy territory, count its escape squares.',
  back_rank_mate:
    'Give your king an escape square (a pawn move like h3 or h6) before the back rank becomes weak.',
  smothered_mate: 'When your king is boxed in by its own pieces, watch for enemy knight checks.',
  promotion: 'Stop passed pawns early: blockade them or attack them before they run.',
};

const MISSED_TIP: Record<Motif, string> = {
  fork: 'Look for a square where one of your pieces attacks two targets, especially knight jumps and queen checks.',
  pin: 'Look for enemy pieces standing in line with their king or queen, and pin them.',
  skewer:
    'When the enemy king or queen sits on an open line with a piece behind it, look for a skewer.',
  discovered_attack:
    'Look at your long-range pieces behind your own pieces: moving the front piece with a threat can win material.',
  discovered_check:
    'When one of your pieces blocks your own check on the king, moving it with a threat wins material.',
  double_check:
    'Look for a move that checks with two pieces at once: the king must move and cannot take.',
  removing_defender: 'Find the defender of the target, and ask whether you can take it first.',
  overloaded: 'Find an enemy piece doing two jobs, and make it choose.',
  deflection:
    'Find the defender holding things together, and drag it away with a check or capture.',
  attraction: 'Consider sacrifices that pull the king or queen to a square where you can hit it.',
  interference: 'Look for a square between an enemy defender and what it guards.',
  clearance: 'If one of your own pieces is in the way, move it with tempo to make room.',
  trapped_piece: 'Look for enemy pieces with few safe squares, then take those squares away.',
  back_rank_mate: 'When the enemy king has no escape square, look for a check on the back rank.',
  smothered_mate: 'When the enemy king is boxed in by its own pieces, look for knight checks.',
  promotion: 'Push passed pawns when the promotion square can be reached safely.',
};

const motifOf = (e: Record<string, unknown>): Motif | null => {
  const m = str(e.motif);
  return m && m in MOTIF_NAMES ? (m as Motif) : null;
};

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
      const m = motifOf(evidence);
      if (m) return { key: `allowed:${m}`, text: `allowed ${MOTIF_NAMES[m]}`, tip: ALLOWED_TIP[m] };
      if (str(evidence.motifSan))
        return { key: 'allowed:fork', text: 'allowed a fork', tip: ALLOWED_TIP.fork };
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
    case 'allowed_mate': {
      const m = motifOf(evidence);
      return m
        ? { key: `allowed:${m}`, text: `allowed ${MOTIF_NAMES[m]}`, tip: ALLOWED_TIP[m] }
        : { key: 'allowed_mate', text: 'allowed a forced checkmate', tip: TIP_OPPONENT };
    }
    case 'missed_tactic': {
      const m = motifOf(evidence);
      return m
        ? { key: `missed:${m}`, text: `missed ${MOTIF_NAMES[m]}`, tip: MISSED_TIP[m] }
        : { key: 'missed:combo', text: 'missed a combination that wins material', tip: TIP_OWN };
    }
    case 'missed_capture':
      return piece
        ? { key: `capture:${piece}`, text: `missed a chance to win a ${piece}`, tip: TIP_OWN }
        : null;
    case 'missed_mate': {
      const m = motifOf(evidence);
      return m
        ? { key: `missed:${m}`, text: `missed ${MOTIF_NAMES[m]}`, tip: MISSED_TIP[m] }
        : { key: 'missed_mate', text: 'missed a forced checkmate', tip: TIP_OWN };
    }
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
