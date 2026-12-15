import type { Side } from './position.js';

/** Engine score from the side to move's point of view, as UCI reports it. */
export type UciScore = { kind: 'cp'; value: number } | { kind: 'mate'; value: number };

export interface UciInfo {
  depth: number;
  multipv: number;
  score: UciScore;
  /** Set when the score is only a bound (from aspiration windows); not a final value. */
  bound: 'lower' | 'upper' | null;
  nodes: number | null;
  pv: string[];
}

/** A finished engine line from White's point of view. Exactly one of cp / mate is non-null. */
export interface EngineLine {
  pv: string[];
  cp: number | null;
  mate: number | null;
}

/** Parse a UCI "info" line carrying a score and PV. Returns null for other info lines. */
export function parseInfoLine(line: string): UciInfo | null {
  const t = line.trim().split(/\s+/);
  if (t[0] !== 'info') return null;
  let depth: number | null = null;
  let multipv = 1;
  let score: UciScore | null = null;
  let bound: UciInfo['bound'] = null;
  let nodes: number | null = null;
  let pv: string[] = [];
  for (let i = 1; i < t.length; i++) {
    switch (t[i]) {
      case 'depth':
        depth = Number(t[++i]);
        break;
      case 'multipv':
        multipv = Number(t[++i]);
        break;
      case 'nodes':
        nodes = Number(t[++i]);
        break;
      case 'score': {
        const kind = t[++i];
        const value = Number(t[++i]);
        if ((kind === 'cp' || kind === 'mate') && Number.isFinite(value)) score = { kind, value };
        if (t[i + 1] === 'lowerbound' || t[i + 1] === 'upperbound') {
          bound = t[++i] === 'lowerbound' ? 'lower' : 'upper';
        }
        break;
      }
      case 'pv':
        pv = t.slice(i + 1);
        i = t.length;
        break;
      case 'string':
        return null;
      default:
        // Other fields (seldepth, nps, time, hashfull, …) are not needed.
        break;
    }
  }
  if (depth === null || !Number.isFinite(depth) || !score || pv.length === 0) return null;
  return { depth, multipv, score, bound, nodes, pv };
}

/** Convert an engine score (side-to-move POV) to a stored line (White POV). */
export function toWhiteLine(info: Pick<UciInfo, 'score' | 'pv'>, turn: Side): EngineLine {
  const sign = turn === 'white' ? 1 : -1;
  return info.score.kind === 'cp'
    ? { pv: info.pv, cp: info.score.value * sign, mate: null }
    : { pv: info.pv, cp: null, mate: info.score.value * sign };
}
