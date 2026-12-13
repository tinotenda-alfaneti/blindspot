import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  fenAfterUci,
  lineWin,
  positionFromFen,
  terminalState,
  toWhiteLine,
  type AcademyTask,
  type Side,
} from '@chesslab/chess-domain';
import { UciEngine } from '../src/engine/uci-engine.js';

const local = fileURLToPath(
  new URL('../../../.stockfish/stockfish/stockfish-windows-x86-64-universal.exe', import.meta.url),
);
const enginePath = process.env.STOCKFISH_PATH ?? (existsSync(local) ? local : undefined);
const dir = fileURLToPath(new URL('../../../content/academy', import.meta.url));

/** An accepted answer may cost at most this many win-percentage points against the best move. */
const MAX_LOSS = 10;
const DEPTH = 20;

interface Lesson {
  id: string;
  exercises: AcademyTask[];
  mastery: AcademyTask[];
}
const lessons: Lesson[] = readdirSync(dir)
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as Lesson);

describe.skipIf(!enginePath)('academy answers agree with Stockfish', () => {
  const engine = new UciEngine({ path: enginePath ?? '' });
  beforeAll(() => engine.start());
  afterAll(() => engine.quit());

  /** Winning chances for `side` in a position, from the engine (or the rules when it is over). */
  async function winFor(fen: string, side: Side): Promise<number> {
    const end = terminalState(fen);
    if (end === 'stalemate') return 50;
    const turn = positionFromFen(fen).turn;
    if (end === 'checkmate') return turn === side ? 0 : 100;
    await engine.newGame();
    const r = await engine.search(fen, DEPTH, 1, 30_000);
    const top = r.lines[0];
    if (!top) throw new Error(`no engine line for ${fen}`);
    return lineWin(toWhiteLine(top, turn), side);
  }

  it('flags a wrong answer (control)', { timeout: 120_000 }, async () => {
    // Rule of the square: Kf5? walks away and the a-pawn queens (the lesson says so).
    const fen = '8/8/8/4k3/P7/8/8/7K b - - 0 1';
    const best = await winFor(fen, 'black');
    const away = await winFor(fenAfterUci(fen, 'e5f5')!, 'black');
    expect(best - away).toBeGreaterThan(MAX_LOSS);
    // King and pawn: retreating with Kd5? throws the win away.
    const kp = '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1';
    const retreat = await winFor(fenAfterUci(kp, 'e6d5')!, 'white');
    expect((await winFor(kp, 'white')) - retreat).toBeGreaterThan(MAX_LOSS);
  });

  for (const lesson of lessons) {
    for (const section of ['exercises', 'mastery'] as const) {
      lesson[section].forEach((task, i) => {
        it(`${lesson.id} ${section}[${i}]`, { timeout: 300_000 }, async () => {
          let fen = task.fen;
          const side = positionFromFen(fen).turn;
          for (let k = 0; 2 * k < task.solution.length; k++) {
            const answers = [task.solution[2 * k]!, ...(k === 0 ? (task.accept ?? []) : [])];
            const best = await winFor(fen, side);
            for (const uci of answers) {
              const after = fenAfterUci(fen, uci)!;
              const win = await winFor(after, side);
              expect(
                best - win,
                `${uci} at step ${k + 1}: best ${best.toFixed(1)}%, answer ${win.toFixed(1)}%`,
              ).toBeLessThanOrEqual(MAX_LOSS);
            }
            const reply = task.solution[2 * k + 1];
            fen = fenAfterUci(fenAfterUci(fen, task.solution[2 * k]!)!, reply ?? '') ?? fen;
            if (!reply) break;
          }
        });
      });
    }
  }
});
