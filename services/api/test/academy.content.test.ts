import { describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { loadLessons } from '../src/modules/academy/content.js';

const dir = fileURLToPath(new URL('../../../content/academy', import.meta.url));

describe('academy content', () => {
  it('every lesson file parses and every task is legal, mates and wins what it claims', async () => {
    const { lessons, problems } = await loadLessons(dir);
    expect(problems).toEqual([]);
    expect(lessons.map((l) => l.id)).toEqual([
      'opening-principles',
      'blunder-check',
      'tactics-basics',
      'basic-mates',
      'king-and-pawn',
      'rook-endings',
    ]);
  });
});
