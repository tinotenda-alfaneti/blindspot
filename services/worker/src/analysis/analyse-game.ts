import { terminalState, toWhiteLine, type EngineLine, type Side } from '@chesslab/chess-domain';
import type { EngineId, SearchResult } from '../engine/uci-engine.js';

export interface AnalysisLimits {
  depth: number;
  multipv: number;
}

export interface EvalRecord {
  ply: number;
  depth: number;
  nodes: number | null;
  lines: EngineLine[];
  terminal: 'checkmate' | 'stalemate' | null;
}

export interface AnalysisJobData {
  limits: AnalysisLimits;
  positions: { ply: number; fen: string }[];
  /** Plies already evaluated by an earlier attempt (resume after a crash or retry). */
  donePlies: Set<number>;
}

export interface AnalysisStore {
  load(analysisId: string): Promise<AnalysisJobData | null>;
  markRunning(analysisId: string, engine: EngineId, total: number): Promise<void>;
  saveEval(analysisId: string, rec: EvalRecord, progress: number): Promise<void>;
  markDone(analysisId: string): Promise<void>;
  markFailed(analysisId: string, error: string): Promise<void>;
}

export interface SearchEngine {
  id: EngineId;
  newGame(): Promise<void>;
  search(fen: string, depth: number, multipv: number, timeoutMs: number): Promise<SearchResult>;
}

export const POSITION_TIMEOUT_MS = 30_000;

/** Analyse every position of a game, saving each evaluation as it completes. */
export async function analyseGame(
  analysisId: string,
  store: AnalysisStore,
  engine: SearchEngine,
  timeoutMs = POSITION_TIMEOUT_MS,
): Promise<void> {
  const data = await store.load(analysisId);
  if (!data) return; // Analysis was deleted (e.g. game removed): nothing to do.
  const { limits, positions, donePlies } = data;
  try {
    await store.markRunning(analysisId, engine.id, positions.length);
    await engine.newGame();
    let progress = donePlies.size;
    for (const { ply, fen } of positions) {
      if (donePlies.has(ply)) continue;
      const terminal = terminalState(fen);
      let rec: EvalRecord;
      if (terminal) {
        rec = { ply, depth: 0, nodes: null, lines: [], terminal };
      } else {
        const turn: Side = fen.split(' ')[1] === 'b' ? 'black' : 'white';
        const res = await engine.search(fen, limits.depth, limits.multipv, timeoutMs);
        if (res.lines.length === 0) throw new Error(`Engine returned no lines at ply ${ply}`);
        rec = {
          ply,
          depth: res.depth,
          nodes: res.nodes,
          lines: res.lines.map((l) => toWhiteLine(l, turn)),
          terminal: null,
        };
      }
      progress++;
      await store.saveEval(analysisId, rec, progress);
    }
    await store.markDone(analysisId);
  } catch (err) {
    await store.markFailed(analysisId, err instanceof Error ? err.message : String(err));
    throw err;
  }
}
