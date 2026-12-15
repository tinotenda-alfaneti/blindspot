import { describe, expect, it } from 'vitest';
import { parseInfoLine, toWhiteLine } from '../src/engine.js';

describe('parseInfoLine', () => {
  it('parses mate scores with multipv', () => {
    const i = parseInfoLine(
      'info depth 10 seldepth 2 multipv 1 score mate 1 nodes 1567 nps 261166 hashfull 0 tbhits 0 time 6 pv h5f7',
    );
    expect(i).toEqual({
      depth: 10,
      multipv: 1,
      score: { kind: 'mate', value: 1 },
      bound: null,
      nodes: 1567,
      pv: ['h5f7'],
    });
  });

  it('parses cp scores, bounds and long PVs', () => {
    const i = parseInfoLine(
      'info depth 18 multipv 2 score cp -35 upperbound nodes 99 pv e7e5 g1f3 b8c6',
    );
    expect(i?.score).toEqual({ kind: 'cp', value: -35 });
    expect(i?.bound).toBe('upper');
    expect(i?.pv).toEqual(['e7e5', 'g1f3', 'b8c6']);
  });

  it('ignores non-score info lines', () => {
    expect(parseInfoLine('info string NNUE evaluation using nn-xyz.nnue')).toBeNull();
    expect(parseInfoLine('info depth 3 currmove e2e4 currmovenumber 1')).toBeNull();
    expect(parseInfoLine('bestmove e2e4')).toBeNull();
  });
});

describe('toWhiteLine', () => {
  it('flips scores when black is to move', () => {
    expect(toWhiteLine({ score: { kind: 'cp', value: 50 }, pv: ['e7e5'] }, 'black')).toEqual({
      pv: ['e7e5'],
      cp: -50,
      mate: null,
    });
    expect(toWhiteLine({ score: { kind: 'mate', value: -2 }, pv: ['a'] }, 'black').mate).toBe(2);
    expect(toWhiteLine({ score: { kind: 'cp', value: 50 }, pv: ['e2e4'] }, 'white').cp).toBe(50);
  });
});
