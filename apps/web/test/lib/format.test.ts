import { describe, expect, it } from 'vitest';
import { nameOf, outcomeFor } from '../../src/lib/format';

describe('outcomeFor', () => {
  it('reads results from the player perspective', () => {
    expect(outcomeFor({ result: '1-0', playerColor: 'white' })).toBe('win');
    expect(outcomeFor({ result: '1-0', playerColor: 'black' })).toBe('loss');
    expect(outcomeFor({ result: '1/2-1/2', playerColor: null })).toBe('draw');
    expect(outcomeFor({ result: '0-1', playerColor: null })).toBe('unknown');
    expect(outcomeFor({ result: '*', playerColor: 'white' })).toBe('unknown');
  });

  it('names a game White vs Black - ddmmyy', () => {
    const playedAt = '2026-11-18T20:00:00Z';
    expect(nameOf({ white: 'me', black: 'them', playedAt, playerColor: 'white' })).toBe(
      'Me vs them - 181126',
    );
    expect(nameOf({ white: 'a', black: 'b', playedAt, playerColor: null })).toBe('a vs b - 181126');
  });
});
