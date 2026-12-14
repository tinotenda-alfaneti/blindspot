import { positionFromFen, positionKey, type Side } from './position.js';

/**
 * Playing a position out against the engine: endgame drills with a known result, and
 * positions from the player's own games (convert a win, or hold a worse position).
 * Pure functions: the server supplies engine moves and evaluations.
 */

export type PlayoutGoal = 'mate' | 'promote' | 'draw' | 'convert' | 'hold';

export interface EndgameDrill {
  id: string;
  title: string;
  fen: string;
  side: Side;
  goal: PlayoutGoal;
  /** Moves the player gets before it counts as a failure. */
  moveLimit: number;
  /** What to do, in one or two sentences. */
  idea: string;
  level: 1 | 2 | 3;
}

export const ENDGAME_DRILLS: EndgameDrill[] = [
  {
    id: 'kq-k',
    title: 'Queen and king vs king',
    fen: '8/8/8/3k4/8/8/8/2Q1K3 w - - 0 1',
    side: 'white',
    goal: 'mate',
    moveLimit: 30,
    idea: 'Use the queen a knight’s move away from the king to shrink its box, then bring your king up. Check for stalemate before every queen move.',
    level: 1,
  },
  {
    id: 'krr-k',
    title: 'Two rooks: the ladder',
    fen: '8/8/8/4k3/8/8/8/RR4K1 w - - 0 1',
    side: 'white',
    goal: 'mate',
    moveLimit: 20,
    idea: 'The rooks take turns checking and cutting off a rank. If the king attacks a rook, swing it to the far side of the board.',
    level: 1,
  },
  {
    id: 'kr-k',
    title: 'Rook and king vs king',
    fen: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1',
    side: 'white',
    goal: 'mate',
    moveLimit: 40,
    idea: 'Cut the king off with the rook, bring your king opposite it, then check. When nothing else works, make a waiting move with the rook.',
    level: 2,
  },
  {
    id: 'kp-sixth',
    title: 'King in front of the pawn',
    fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1',
    side: 'white',
    goal: 'promote',
    moveLimit: 20,
    idea: 'With your king on the sixth rank in front of the pawn you win whoever is to move. Keep the opposition and the pawn walks through.',
    level: 1,
  },
  {
    id: 'kp-key-squares',
    title: 'Key squares',
    fen: '8/8/3k4/8/3K4/8/3P4/8 w - - 0 1',
    side: 'white',
    goal: 'promote',
    moveLimit: 25,
    idea: 'Your king already stands on a key square in front of the pawn. Keep it in front and take the opposition; push the pawn only when the king has cleared the way.',
    level: 2,
  },
  {
    id: 'kp-defend-opposition',
    title: 'Hold the draw: opposition',
    fen: '8/8/4k3/8/8/4K3/4P3/8 b - - 0 1',
    side: 'black',
    goal: 'draw',
    moveLimit: 30,
    idea: 'Stay in front of the pawn and take the opposition each time the white king steps forward. When the pawn reaches your second rank, step straight back.',
    level: 2,
  },
  {
    id: 'square-rule',
    title: 'Catch the pawn: the square',
    fen: '7k/8/8/8/p7/8/8/4K3 w - - 0 1',
    side: 'white',
    goal: 'draw',
    moveLimit: 10,
    idea: 'Draw the square from the pawn to its queening rank. If your king can step into it, it catches the pawn.',
    level: 1,
  },
  {
    id: 'lucena',
    title: 'Lucena: build a bridge',
    fen: '1K6/1P1k4/8/8/8/8/r7/2R5 w - - 0 1',
    side: 'white',
    goal: 'promote',
    moveLimit: 25,
    idea: 'Push the enemy king away with a check, lift your rook to the fourth rank, then walk your king out. When the checks come, the rook blocks them.',
    level: 3,
  },
  {
    id: 'philidor',
    title: 'Philidor: hold the rook ending',
    fen: '4k3/R7/8/4PK2/8/8/8/1r6 b - - 0 1',
    side: 'black',
    goal: 'draw',
    moveLimit: 30,
    idea: 'Put your rook on your third rank to keep the king out. Once the pawn steps onto that rank, drop the rook to the back and check from behind.',
    level: 3,
  },
];

export const drillById = (id: string) => ENDGAME_DRILLS.find((d) => d.id === id);

export type GameEnd = 'checkmate' | 'stalemate' | 'insufficient' | 'threefold' | 'fifty';

/** How the game has ended, given the current FEN and every position key so far. */
export function gameEnd(fen: string, keys: string[]): GameEnd | null {
  const pos = positionFromFen(fen);
  if (pos.isCheckmate()) return 'checkmate';
  if (pos.isStalemate()) return 'stalemate';
  if (pos.isInsufficientMaterial()) return 'insufficient';
  if (pos.halfmoves >= 100) return 'fifty';
  const key = positionKey(pos);
  if (keys.filter((k) => k === key).length >= 3) return 'threefold';
  return null;
}

export interface PlayoutState {
  goal: PlayoutGoal;
  side: Side;
  /** Position now (after the engine's reply, or after the player's move if that ended it). */
  fen: string;
  /** Position keys of every position so far, including the start and the current one. */
  keys: string[];
  /** Moves the player has made. */
  playerMoves: number;
  moveLimit: number;
  /** Player's winning chances (0–100) from the engine, when known. */
  playerWin: number | null;
}

export type PlayoutVerdict =
  { status: 'continue' } | { status: 'success' | 'fail'; reason: string };

const hasQueen = (fen: string, side: Side) =>
  fen.split(' ')[0]!.includes(side === 'white' ? 'Q' : 'q');

export function judgePlayout(s: PlayoutState, startedWithQueen = false): PlayoutVerdict {
  const end = gameEnd(s.fen, s.keys);
  const toMove: Side = s.fen.split(' ')[1] === 'w' ? 'white' : 'black';
  if (end === 'checkmate') {
    return toMove === s.side
      ? { status: 'fail', reason: 'You were checkmated.' }
      : { status: 'success', reason: 'Checkmate.' };
  }
  const drawn = end !== null;
  const drawReason = `Draw by ${end === 'threefold' ? 'repetition' : end === 'fifty' ? 'the fifty-move rule' : end === 'insufficient' ? 'insufficient material' : 'stalemate'}.`;
  const win = s.playerWin;
  const outOfMoves = s.playerMoves >= s.moveLimit;
  switch (s.goal) {
    case 'mate':
      if (drawn) return { status: 'fail', reason: `${drawReason} The win slipped away.` };
      if (win !== null && win < 70)
        return { status: 'fail', reason: 'You lost material and the win.' };
      if (outOfMoves) return { status: 'fail', reason: `No mate within ${s.moveLimit} moves.` };
      return { status: 'continue' };
    case 'promote':
      if (drawn) return { status: 'fail', reason: `${drawReason} The win slipped away.` };
      if (!startedWithQueen && hasQueen(s.fen, s.side) && (win === null || win >= 90))
        return { status: 'success', reason: 'You queened safely. The rest is the queen mate.' };
      if (win !== null && win < 70)
        return { status: 'fail', reason: 'That let the win go: the position is a draw now.' };
      if (outOfMoves)
        return { status: 'fail', reason: `No safe promotion within ${s.moveLimit} moves.` };
      return { status: 'continue' };
    case 'draw':
      if (drawn) return { status: 'success', reason: `${drawReason} You held.` };
      if (win !== null && win < 15) return { status: 'fail', reason: 'The position is lost now.' };
      if (outOfMoves) return { status: 'success', reason: `You held for ${s.moveLimit} moves.` };
      return { status: 'continue' };
    case 'convert':
      if (drawn) return { status: 'fail', reason: `${drawReason} The win slipped away.` };
      if (win !== null && win < 60)
        return { status: 'fail', reason: 'Your advantage slipped away.' };
      if (outOfMoves)
        return win !== null && win >= 85
          ? { status: 'success', reason: `Still clearly winning after ${s.moveLimit} moves.` }
          : { status: 'fail', reason: `Not winning clearly enough after ${s.moveLimit} moves.` };
      return { status: 'continue' };
    case 'hold':
      if (drawn) return { status: 'success', reason: `${drawReason} You saved it.` };
      if (win !== null && win < 10) return { status: 'fail', reason: 'The position collapsed.' };
      if (outOfMoves)
        return { status: 'success', reason: `You kept it alive for ${s.moveLimit} moves.` };
      return { status: 'continue' };
  }
}
