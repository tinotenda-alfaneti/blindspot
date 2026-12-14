import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { createGunzip, createZstdDecompress, zstdDecompressSync } from 'node:zlib';
import { Transform, type Readable, type Writable } from 'node:stream';
import { parsePuzzleCsvLine, type LichessPuzzleRow } from '@chesslab/chess-domain';
import type { DB } from '@chesslab/db';

export interface PuzzleImportOptions {
  minPlays: number;
  minPopularity: number;
  minRating: number;
  maxRating: number;
}

/** Defaults keep well-tested, well-liked puzzles a club player can use (about 3.3 M of 6.2 M). */
export const DEFAULT_IMPORT: PuzzleImportOptions = {
  minPlays: 300,
  minPopularity: 80,
  minRating: 400,
  maxRating: 2400,
};

export const keepPuzzle = (r: LichessPuzzleRow, o: PuzzleImportOptions) =>
  r.plays >= o.minPlays &&
  r.popularity >= o.minPopularity &&
  r.rating >= o.minRating &&
  r.rating <= o.maxRating &&
  r.moves.length >= 2;

/**
 * Decodes a zstd file frame by frame. Node's zstd decoder stops after the first frame and rejects
 * skippable frames, and the Lichess dump is written by pzstd: many frames, each preceded by a
 * 4-byte skippable frame holding its compressed size. Each such frame is decoded on its own.
 * A file without those size headers (plain `zstd` output, one frame) streams through one decoder.
 */
export function zstdFileDecoder(): Transform {
  let pending: Buffer = Buffer.alloc(0);
  let frameSize: number | null = null; // size of the frame that follows the last size header
  let inner: Transform | null = null; // streaming decoder for a file without size headers
  return new Transform({
    transform(chunk: Buffer, _enc, done) {
      if (inner) {
        inner.write(chunk, done);
        return;
      }
      pending = pending.length ? Buffer.concat([pending, chunk]) : chunk;
      try {
        for (;;) {
          if (frameSize !== null) {
            if (pending.length < frameSize) break;
            this.push(zstdDecompressSync(pending.subarray(0, frameSize)));
            pending = pending.subarray(frameSize);
            frameSize = null;
            continue;
          }
          if (pending.length < 8) break;
          if ((pending.readUInt32LE(0) & 0xfffffff0) >>> 0 !== 0x184d2a50) {
            inner = createZstdDecompress();
            inner.on('data', (c: Buffer) => this.push(c));
            inner.on('error', (e) => this.destroy(e));
            const rest = pending;
            pending = Buffer.alloc(0);
            inner.write(rest, done);
            return;
          }
          const size = pending.readUInt32LE(4);
          if (pending.length < 8 + size) break;
          if (size === 4) frameSize = pending.readUInt32LE(8);
          pending = pending.subarray(8 + size);
        }
      } catch (e) {
        done(e as Error);
        return;
      }
      done();
    },
    flush(done) {
      if (inner) {
        inner.once('end', () => done());
        inner.end();
      } else if (pending.length || frameSize !== null) {
        done(new Error('The zstd file ends in the middle of a frame.'));
      } else done();
    },
  });
}

/** Pipe through each stage; an error anywhere ends the final stream with that error. */
function chain(first: Readable, ...rest: (Readable & Writable)[]): Readable {
  let out = first;
  for (const next of rest) out = out.pipe(next);
  for (const s of [first, ...rest.slice(0, -1)]) s.on('error', (e: Error) => out.destroy(e));
  return out;
}

export function openPuzzleFile(path: string): Readable {
  const file = createReadStream(path);
  if (path.endsWith('.zst')) return chain(file, zstdFileDecoder());
  if (path.endsWith('.gz')) return chain(file, createGunzip());
  return file;
}

/** Stream the Lichess puzzle CSV into the puzzles table. Re-running skips puzzles already there. */
export async function importPuzzles(
  db: DB,
  input: Readable,
  opts: PuzzleImportOptions = DEFAULT_IMPORT,
  onProgress?: (read: number, kept: number) => void,
): Promise<{ read: number; kept: number }> {
  let read = 0;
  let kept = 0;
  let batch: LichessPuzzleRow[] = [];
  const flush = async () => {
    if (!batch.length) return;
    await db
      .insertInto('puzzles')
      .values(
        batch.map((r) => ({
          id: r.id,
          fen: r.fen,
          moves: r.moves,
          rating: r.rating,
          ratingDev: r.ratingDev,
          popularity: r.popularity,
          plays: r.plays,
          themes: r.themes,
          gameUrl: r.gameUrl,
          openingTags: r.openingTags,
        })),
      )
      .onConflict((oc) => oc.column('id').doNothing())
      .execute();
    batch = [];
  };
  for await (const line of createInterface({ input, crlfDelay: Infinity })) {
    const row = parsePuzzleCsvLine(line);
    if (!row) continue;
    read++;
    if (!keepPuzzle(row, opts)) continue;
    batch.push(row);
    kept++;
    if (batch.length >= 1000) {
      await flush();
      if (kept % 50_000 === 0) onProgress?.(read, kept);
    }
  }
  await flush();
  return { read, kept };
}
