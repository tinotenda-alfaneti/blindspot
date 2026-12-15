import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createInterface } from 'node:readline';
import { parseInfoLine, type UciInfo } from '@blindspot/chess-domain';

export interface EngineId {
  name: string;
  version: string;
}

export interface SearchResult {
  /** Final info per multipv index (1-based order), side-to-move POV. */
  lines: UciInfo[];
  bestmove: string | null;
  depth: number;
  nodes: number | null;
  timedOut: boolean;
}

/** Full strength by default; elo (1320+) or skill (0-20) weakens the engine. */
export interface PlayStrength {
  elo?: number;
  skill?: number;
}

export interface EngineOptions {
  path: string;
  threads?: number;
  hashMb?: number;
}

type Waiter = {
  match: (line: string) => boolean;
  resolve: (line: string) => void;
  reject: (e: Error) => void;
};

/**
 * One long-lived Stockfish process speaking UCI. Only one search may run at a time;
 * callers must serialise access (the pool does this).
 */
export class UciEngine {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private waiters: Waiter[] = [];
  private infoListener: ((info: UciInfo) => void) | null = null;
  private busy = false;
  alive = false;
  id: EngineId = { name: 'unknown', version: 'unknown' };

  constructor(private readonly opts: EngineOptions) {}

  async start(timeoutMs = 10_000): Promise<void> {
    const proc = spawn(this.opts.path, [], { stdio: 'pipe' });
    this.proc = proc;
    this.alive = true;
    proc.on('error', (err) => this.die(err));
    proc.on('exit', (code) => this.die(new Error(`Engine exited (code ${code})`)));
    proc.stdin.on('error', () => {});
    createInterface({ input: proc.stdout }).on('line', (line) => this.onLine(line));

    const idLines: string[] = [];
    const collect = (line: string) => {
      if (line.startsWith('id name ')) idLines.push(line.slice(8).trim());
      return line === 'uciok';
    };
    this.send('uci');
    await this.waitFor(collect, timeoutMs);
    this.id = parseEngineId(idLines[0] ?? 'unknown');
    this.send(`setoption name Threads value ${this.opts.threads ?? 1}`);
    this.send(`setoption name Hash value ${this.opts.hashMb ?? 64}`);
    await this.ready(timeoutMs);
  }

  async ready(timeoutMs = 10_000): Promise<void> {
    this.send('isready');
    await this.waitFor((l) => l === 'readyok', timeoutMs);
  }

  async newGame(): Promise<void> {
    this.send('ucinewgame');
    await this.ready();
  }

  /** Search a position. On timeout the search is stopped and the best result so far returned. */
  async search(
    fen: string,
    depth: number,
    multipv: number,
    timeoutMs: number,
  ): Promise<SearchResult> {
    if (this.busy) throw new Error('Engine is busy');
    this.send('setoption name UCI_LimitStrength value false');
    this.send('setoption name Skill Level value 20');
    return this.run(fen, `go depth ${depth}`, multipv, timeoutMs);
  }

  /**
   * Choose a move to play against a person, optionally weakened. Strength is either a
   * UCI_Elo (Stockfish accepts 1320 and up) or a Skill Level 0-20 for weaker play.
   */
  async play(fen: string, strength: PlayStrength, movetimeMs = 400): Promise<SearchResult> {
    if (this.busy) throw new Error('Engine is busy');
    if (strength.elo !== undefined) {
      this.send('setoption name Skill Level value 20');
      this.send('setoption name UCI_LimitStrength value true');
      this.send(`setoption name UCI_Elo value ${strength.elo}`);
    } else {
      this.send('setoption name UCI_LimitStrength value false');
      this.send(`setoption name Skill Level value ${strength.skill ?? 20}`);
    }
    return this.run(fen, `go movetime ${movetimeMs}`, 1, movetimeMs + 10_000);
  }

  private async run(
    fen: string,
    go: string,
    multipv: number,
    timeoutMs: number,
  ): Promise<SearchResult> {
    if (this.busy) throw new Error('Engine is busy');
    this.busy = true;
    const latest = new Map<number, UciInfo>();
    let maxDepth = 0;
    let nodes: number | null = null;
    this.infoListener = (info) => {
      nodes = info.nodes ?? nodes;
      // Bound scores are provisional; keep the last exact score per line.
      if (info.bound && latest.has(info.multipv)) return;
      latest.set(info.multipv, info);
      maxDepth = Math.max(maxDepth, info.depth);
    };
    try {
      this.send(`setoption name MultiPV value ${multipv}`);
      this.send(`position fen ${fen}`);
      this.send(go);
      let timedOut = false;
      let best: string;
      try {
        best = await this.waitFor((l) => l.startsWith('bestmove'), timeoutMs);
      } catch {
        timedOut = true;
        this.send('stop');
        best = await this.waitFor((l) => l.startsWith('bestmove'), 5_000);
      }
      const move = best.split(/\s+/)[1];
      // Only report lines that reached the final depth (lower multipv lines can lag behind).
      const lines = [...latest.values()]
        .filter((l) => l.depth >= maxDepth - 1)
        .sort((a, b) => a.multipv - b.multipv);
      return {
        lines,
        bestmove: move && move !== '(none)' ? move : null,
        depth: maxDepth,
        nodes,
        timedOut,
      };
    } finally {
      this.infoListener = null;
      this.busy = false;
    }
  }

  async quit(): Promise<void> {
    if (!this.proc || !this.alive) return;
    const proc = this.proc;
    const exited = new Promise<void>((r) => proc.once('exit', () => r()));
    this.send('quit');
    const timer = setTimeout(() => proc.kill('SIGKILL'), 2_000);
    await exited;
    clearTimeout(timer);
  }

  kill(): void {
    this.proc?.kill('SIGKILL');
  }

  private send(cmd: string): void {
    if (!this.alive || !this.proc) throw new Error('Engine is not running');
    this.proc.stdin.write(`${cmd}\n`);
  }

  private onLine(raw: string): void {
    const line = raw.trim();
    if (this.infoListener && line.startsWith('info ')) {
      const info = parseInfoLine(line);
      if (info) this.infoListener(info);
    }
    const i = this.waiters.findIndex((w) => w.match(line));
    if (i >= 0) this.waiters.splice(i, 1)[0]!.resolve(line);
  }

  private waitFor(match: (line: string) => boolean, timeoutMs: number): Promise<string> {
    return new Promise((resolve, reject) => {
      const w: Waiter = {
        match,
        resolve: (l) => {
          clearTimeout(timer);
          resolve(l);
        },
        reject: (e) => {
          clearTimeout(timer);
          reject(e);
        },
      };
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((x) => x !== w);
        reject(new Error(`Engine timed out after ${timeoutMs} ms`));
      }, timeoutMs);
      this.waiters.push(w);
    });
  }

  private die(err: Error): void {
    if (!this.alive) return;
    this.alive = false;
    for (const w of this.waiters.splice(0)) w.reject(err);
  }
}

/** "Stockfish 19" → { name: "Stockfish", version: "19" }. */
export function parseEngineId(idName: string): EngineId {
  const [name, ...rest] = idName.trim().split(/\s+/);
  return { name: name || 'unknown', version: rest.join(' ') || 'unknown' };
}
