import { describe, expect, it } from 'vitest';
import {
  analyseGame,
  type AnalysisStore,
  type EvalRecord,
  type SearchEngine,
} from '../../src/analysis/analyse-game.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const MATED = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';

function memoryStore(positions: { ply: number; fen: string }[], done: number[] = []) {
  const evals: EvalRecord[] = [];
  const log: string[] = [];
  const store: AnalysisStore = {
    load: async () => ({ limits: { depth: 10, multipv: 2 }, positions, donePlies: new Set(done) }),
    markRunning: async (_id, engine, total) => void log.push(`running ${engine.name} ${total}`),
    saveEval: async (_id, rec, progress) => {
      evals.push(rec);
      log.push(`progress ${progress}`);
    },
    markDone: async () => void log.push('done'),
    markFailed: async (_id, e) => void log.push(`failed ${e}`),
  };
  return { store, evals, log };
}

function fakeEngine(fail = false): SearchEngine & { searched: string[] } {
  const searched: string[] = [];
  return {
    id: { name: 'Stockfish', version: '19' },
    searched,
    newGame: async () => {},
    search: async (fen) => {
      searched.push(fen);
      if (fail) throw new Error('boom');
      return {
        lines: [
          {
            depth: 10,
            multipv: 1,
            score: { kind: 'cp', value: 30 },
            bound: null,
            nodes: 100,
            pv: ['e7e5'],
          },
        ],
        bestmove: 'e7e5',
        depth: 10,
        nodes: 100,
        timedOut: false,
      };
    },
  };
}

describe('analyseGame', () => {
  it('stores White-POV evals, skips engine for terminal positions', async () => {
    const { store, evals, log } = memoryStore([
      { ply: 0, fen: START },
      { ply: 1, fen: AFTER_E4 },
      { ply: 4, fen: MATED },
    ]);
    const engine = fakeEngine();
    await analyseGame('a', store, engine);
    expect(engine.searched).toEqual([START, AFTER_E4]);
    expect(evals[0]?.lines[0]?.cp).toBe(30);
    expect(evals[1]?.lines[0]?.cp).toBe(-30); // black to move: flipped
    expect(evals[2]).toMatchObject({ terminal: 'checkmate', lines: [] });
    expect(log).toEqual(['running Stockfish 3', 'progress 1', 'progress 2', 'progress 3', 'done']);
  });

  it('resumes by skipping plies already evaluated', async () => {
    const { store, log } = memoryStore(
      [
        { ply: 0, fen: START },
        { ply: 1, fen: AFTER_E4 },
      ],
      [0],
    );
    const engine = fakeEngine();
    await analyseGame('a', store, engine);
    expect(engine.searched).toEqual([AFTER_E4]);
    expect(log).toContain('progress 2');
  });

  it('marks the analysis failed and rethrows so the job is retried', async () => {
    const { store, log } = memoryStore([{ ply: 0, fen: START }]);
    await expect(analyseGame('a', store, fakeEngine(true))).rejects.toThrow('boom');
    expect(log.at(-1)).toBe('failed boom');
  });
});
