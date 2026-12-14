import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { text } from 'node:stream/consumers';
import { zstdCompressSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { openPuzzleFile, zstdFileDecoder } from './import.js';

/** A frame as pzstd writes it: a skippable frame holding the compressed size, then the frame. */
function pzstdFrame(data: string): Buffer {
  const frame = zstdCompressSync(Buffer.from(data));
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x184d2a50, 0);
  head.writeUInt32LE(4, 4);
  head.writeUInt32LE(frame.length, 8);
  return Buffer.concat([head, frame]);
}

/** Feed a buffer in small, odd-sized chunks so headers straddle chunk boundaries. */
const chunked = (buf: Buffer, size = 5) =>
  Readable.from(
    Array.from({ length: Math.ceil(buf.length / size) }, (_, i) =>
      buf.subarray(i * size, (i + 1) * size),
    ),
  );

describe('zstd skippable frames', () => {
  it('decodes a pzstd multi-frame file', async () => {
    const file = Buffer.concat([pzstdFrame('a,b\n'), pzstdFrame('c,d\n'), pzstdFrame('e,f\n')]);
    const out = chunked(file).pipe(zstdFileDecoder());
    expect(await text(out)).toBe('a,b\nc,d\ne,f\n');
  });

  it('passes a plain zstd stream through', async () => {
    const file = zstdCompressSync(Buffer.from('x,y\n'));
    const out = chunked(file, 3).pipe(zstdFileDecoder());
    expect(await text(out)).toBe('x,y\n');
  });

  it('openPuzzleFile reads pzstd and surfaces a corrupt file as an error', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pz-'));
    const good = join(dir, 'good.csv.zst');
    writeFileSync(good, Buffer.concat([pzstdFrame('1\n'), pzstdFrame('2\n')]));
    expect(await text(openPuzzleFile(good))).toBe('1\n2\n');
    const bad = join(dir, 'bad.csv.zst');
    writeFileSync(bad, Buffer.from('this is not zstd at all'));
    await expect(text(openPuzzleFile(bad))).rejects.toThrow();
  });
});
