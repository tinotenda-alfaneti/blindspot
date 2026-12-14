import { UciEngine, type EngineOptions } from './uci-engine.js';

export interface PooledEngine {
  engine: UciEngine;
  release(): void;
}

/**
 * A fixed number of long-lived engine processes. Each acquire hands out one
 * engine exclusively, so concurrent jobs never share an engine session.
 * Dead engines are replaced on the next acquire.
 */
export class EnginePool {
  private idle: UciEngine[] = [];
  private waiting: ((e: UciEngine) => void)[] = [];
  private created = 0;
  private closed = false;

  constructor(
    private readonly size: number,
    private readonly opts: EngineOptions,
    private readonly factory: (o: EngineOptions) => UciEngine = (o) => new UciEngine(o),
  ) {}

  async acquire(): Promise<PooledEngine> {
    if (this.closed) throw new Error('Engine pool is closed');
    let engine = this.idle.pop();
    while (engine && !engine.alive) {
      this.created--;
      engine = this.idle.pop();
    }
    if (!engine) {
      if (this.created < this.size) {
        this.created++;
        try {
          engine = this.factory(this.opts);
          await engine.start();
        } catch (err) {
          this.created--;
          throw err;
        }
      } else {
        engine = await new Promise<UciEngine>((resolve) => this.waiting.push(resolve));
        if (!engine.alive) {
          this.created--;
          return this.acquire();
        }
      }
    }
    const e = engine;
    let released = false;
    return {
      engine: e,
      release: () => {
        if (released) return;
        released = true;
        const next = this.waiting.shift();
        if (next) next(e);
        else this.idle.push(e);
      },
    };
  }

  async close(): Promise<void> {
    this.closed = true;
    await Promise.all(this.idle.splice(0).map((e) => e.quit()));
  }
}
