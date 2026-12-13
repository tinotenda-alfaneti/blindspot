import { describe, expect, it } from 'vitest';
import { opponentOf, outcomeFor } from './format';

describe('outcomeFor', () => {
  it('reads results from the player perspective', () => {
    expect(outcomeFor({ result: '1-0', playerColor: 'white' })).toBe('win');
    expect(outcomeFor({ result: '1-0', playerColor: 'black' })).toBe('loss');
    expect(outcomeFor({ result: '1/2-1/2', playerColor: null })).toBe('draw');
    expect(outcomeFor({ result: '0-1', playerColor: null })).toBe('unknown');
    expect(outcomeFor({ result: '*', playerColor: 'white' })).toBe('unknown');
  });

  it('names the opponent', () => {
    expect(opponentOf({ white: 'me', black: 'them', playerColor: 'white' })).toBe('them');
  });
});
