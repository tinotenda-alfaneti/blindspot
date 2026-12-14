import { EnginePool, type PlayStrength, type SearchResult } from '@chesslab/engine';
import type { PlayoutLevel } from '@chesslab/api-contracts';

/** Chooses the engine's moves when the player plays a position out. */
export interface MovePlayer {
  play(fen: string, strength: PlayStrength): Promise<SearchResult>;
}

export const LEVELS: Record<PlayoutLevel, PlayStrength> = {
  beginner: { skill: 3 },
  club: { elo: 1500 },
  strong: { elo: 2000 },
  max: {},
};

/**
 * One Stockfish process, started on the first request (never at boot), so the engine
 * only runs when the player asks for a move.
 */
export class LazyEnginePlayer implements MovePlayer {
  private pool: EnginePool | null = null;
  constructor(private readonly path: string) {}

  async play(fen: string, strength: PlayStrength): Promise<SearchResult> {
    this.pool ??= new EnginePool(1, { path: this.path, threads: 1, hashMb: 32 });
    const { engine, release } = await this.pool.acquire();
    try {
      return await engine.play(fen, strength, 400);
    } finally {
      release();
    }
  }

  async close(): Promise<void> {
    await this.pool?.close();
  }
}
