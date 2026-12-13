import { describe, expect, it } from 'vitest';
import { checkSteps, netGain, validateTask, type AcademyTask } from './academy.js';

const fork: AcademyTask = {
  fen: 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1',
  prompt: 'Fork',
  goal: 'win_material',
  minGain: 4,
  solution: ['b5c7', 'e8d7', 'c7a8'],
  explanation: 'Nc7+ then Nxa8.',
};
const mate: AcademyTask = {
  fen: '7k/Q7/6K1/8/8/8/8/8 w - - 0 1',
  prompt: 'Mate',
  goal: 'mate',
  solution: ['a7g7'],
  explanation: 'Qg7#',
};

describe('validateTask', () => {
  it('accepts sound tasks', () => {
    expect(validateTask(fork)).toEqual([]);
    expect(validateTask({ ...mate, accept: ['a7a8'] })).toEqual([]);
  });

  it('catches wrong content', () => {
    expect(validateTask({ ...mate, solution: ['a7b7'] })).toEqual(['a7b7 is not mate']);
    expect(validateTask({ ...fork, minGain: 6 })[0]).toMatch(/wins 5 \(needs 6\)/);
    expect(validateTask({ ...fork, solution: ['b5c7', 'e8d7'] })).toContain(
      'solution must end with a learner move',
    );
    expect(validateTask({ ...fork, solution: ['b5b6'] })).toContain(
      'solution contains an illegal move',
    );
    expect(validateTask({ ...fork, fen: 'nonsense' })[0]).toMatch(/invalid FEN/);
  });

  it('nets out material left hanging', () => {
    // Rxd5 wins the queen but the rook can be taken back by the pawn on e6.
    expect(netGain('4k3/8/4p3/3q4/8/8/8/3RK3 w - - 0 1', ['d1d5'], 'white')).toBe(4);
  });
});

describe('checkSteps', () => {
  it('walks a multi-move solution with scripted replies', () => {
    expect(checkSteps(fork, ['b5c7'])).toEqual({
      status: 'continue',
      reply: { uci: 'e8d7', san: 'Kd7' },
    });
    expect(checkSteps(fork, ['b5c7', 'c7a8'])).toEqual({ status: 'solved' });
    expect(checkSteps(fork, ['b5d6'])).toEqual({ status: 'wrong' });
    expect(checkSteps(fork, ['b5b6'])).toBeNull();
  });

  it('accepts any mate on the final move of a mate task', () => {
    expect(checkSteps(mate, ['a7a8'])).toEqual({ status: 'solved' });
    expect(checkSteps(mate, ['a7b7'])).toEqual({ status: 'wrong' });
  });
});
