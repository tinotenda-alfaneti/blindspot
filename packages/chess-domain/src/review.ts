import { assessMove, type MoveAssessment } from './classify.js';
import type { EngineLine } from './engine.js';
import { templateExplanations, type ExplanationProvider } from './explain.js';
import type { Side } from './position.js';

export interface ReviewPosition {
  ply: number;
  fen: string;
  moveUci: string | null;
  moveSan: string | null;
}

export interface ReviewEval {
  lines: EngineLine[];
  terminal: 'checkmate' | 'stalemate' | null;
}

export interface ReviewedMistake extends MoveAssessment {
  /** Ply of the position after the mistaken move. */
  ply: number;
  fenBefore: string;
  playedUci: string;
  explanation: string;
}

/** Assess every move by `player` in an analysed game. */
export function reviewGame(
  positions: ReviewPosition[],
  evals: Map<number, ReviewEval>,
  player: Side,
  explainer: ExplanationProvider = templateExplanations,
): ReviewedMistake[] {
  const byPly = new Map(positions.map((p) => [p.ply, p]));
  const out: ReviewedMistake[] = [];
  for (const pos of positions) {
    if (pos.ply === 0 || !pos.moveUci) continue;
    const before = byPly.get(pos.ply - 1);
    if (!before) continue;
    const mover: Side = before.fen.split(' ')[1] === 'b' ? 'black' : 'white';
    if (mover !== player) continue;
    const evBefore = evals.get(pos.ply - 1);
    const evAfter = evals.get(pos.ply);
    if (!evBefore || !evAfter || evBefore.terminal) continue;
    const prev = byPly.get(pos.ply - 2);
    const a = assessMove({
      mover,
      fenBefore: before.fen,
      playedUci: pos.moveUci,
      before: evBefore.lines,
      after: evAfter.lines,
      afterTerminal: evAfter.terminal,
      fenPrev: prev?.fen ?? null,
      prevMoveSan: before.moveSan,
    });
    if (a) {
      out.push({
        ...a,
        ply: pos.ply,
        fenBefore: before.fen,
        playedUci: pos.moveUci,
        explanation: explainer.explain(a),
      });
    }
  }
  return out;
}
