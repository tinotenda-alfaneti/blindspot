/**
 * Chess Academy: lesson content lives in data files; these pure helpers validate every task
 * against the rules (legal positions and moves, real mates, real material gains) and grade
 * a learner's moves step by step.
 */
import { makeSanAndPlay } from 'chessops/san';
import { hangingPieces, materialBalance } from './material.js';
import { positionFromFen, type Side } from './position.js';
import { parseUciMove, toUci } from './uci.js';

/**
 * mate: the line ends in checkmate (any mating final move is accepted).
 * win_material: the line wins at least `minGain` pawns net of anything left hanging.
 * best: a positional choice; correctness is checked with Stockfish where available.
 */
export type AcademyGoal = 'mate' | 'win_material' | 'best';

export interface AcademyTask {
  fen: string;
  prompt: string;
  goal: AcademyGoal;
  /** The learner's moves and the opponent's replies, alternating, ending with a learner move. */
  solution: string[];
  /** Other first moves that are equally right (only for one-move tasks). */
  accept?: string[];
  minGain?: number;
  explanation: string;
}

function play(fen: string, ucis: string[]) {
  const pos = positionFromFen(fen);
  for (const u of ucis) {
    const m = parseUciMove(pos, u);
    if (!m) return null;
    pos.play(m);
  }
  return pos;
}

/** Net material won by `side` along a line, minus what it leaves hanging at the end. */
export function netGain(fen: string, line: string[], side: Side): number | null {
  const start = positionFromFen(fen);
  const end = play(fen, line);
  if (!end) return null;
  const hanging = hangingPieces(end.board, side)[0]?.gain ?? 0;
  return materialBalance(end.board, side) - materialBalance(start.board, side) - hanging;
}

/** Every problem with a task; empty when it is sound. */
export function validateTask(t: AcademyTask): string[] {
  const errors: string[] = [];
  let start;
  try {
    start = positionFromFen(t.fen);
  } catch (e) {
    return [`invalid FEN: ${(e as Error).message}`];
  }
  const side = start.turn;
  if (t.solution.length % 2 !== 1) errors.push('solution must end with a learner move');
  const end = play(t.fen, t.solution);
  if (!end) return [...errors, 'solution contains an illegal move'];
  const accept = t.accept ?? [];
  if (accept.length && t.solution.length !== 1) errors.push('accept is only for one-move tasks');
  for (const a of accept) if (!play(t.fen, [a])) errors.push(`illegal accepted move ${a}`);

  const finals = [t.solution, ...accept.map((a) => [a])];
  if (t.goal === 'mate') {
    for (const line of finals)
      if (!play(t.fen, line)?.isCheckmate()) errors.push(`${line.join(' ')} is not mate`);
  } else if (t.goal === 'win_material') {
    if (!t.minGain) errors.push('win_material needs minGain');
    for (const line of finals) {
      const gain = netGain(t.fen, line, side);
      if (gain === null || gain < (t.minGain ?? 1)) {
        errors.push(`${line.join(' ')} wins ${gain} (needs ${t.minGain})`);
      }
    }
  }
  if (!t.prompt.trim() || !t.explanation.trim()) errors.push('prompt and explanation are required');
  return errors;
}

export type StepResult =
  | { status: 'continue'; reply: { uci: string; san: string } }
  | { status: 'solved' }
  | { status: 'wrong' };

/**
 * Grade the learner's moves so far (their moves only, in order). Returns null if a move is
 * illegal. On a correct non-final move, the scripted reply is returned.
 */
export function checkSteps(t: AcademyTask, moves: string[]): StepResult | null {
  const pos = positionFromFen(t.fen);
  const lastStep = (t.solution.length - 1) / 2;
  for (let k = 0; k < moves.length; k++) {
    const m = parseUciMove(pos, moves[k]!);
    if (!m) return null;
    const uci = toUci(pos, m);
    const after = pos.clone();
    after.play(m);
    const expected = t.solution[2 * k];
    const ok =
      uci === expected ||
      (k === 0 && (t.accept ?? []).includes(uci)) ||
      (k === lastStep && t.goal === 'mate' && after.isCheckmate());
    if (!ok) return { status: 'wrong' };
    if (k === lastStep) return { status: 'solved' };
    pos.play(m);
    const replyUci = t.solution[2 * k + 1]!;
    const reply = parseUciMove(pos, replyUci)!;
    const san = makeSanAndPlay(pos, reply);
    if (k === moves.length - 1) return { status: 'continue', reply: { uci: replyUci, san } };
  }
  return { status: 'wrong' };
}
