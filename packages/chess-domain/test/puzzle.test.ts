import { describe, expect, it } from 'vitest';
import { checkPuzzle, playerMoveCount, puzzleHintStep, puzzleLine } from '../src/puzzle.js';

const FORK = 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1';
const fork = {
  fen: FORK,
  solution: ['Nc7+', 'Kd7', 'Nxa8', 'Kc8', 'Kd2'],
  acceptableUci: ['b5c7'],
};

describe('puzzleLine', () => {
  it('stops at the player move that completes the material gain', () => {
    const line = puzzleLine(FORK, fork.solution);
    expect(line.map((m) => m.san)).toEqual(['Nc7+', 'Kd7', 'Nxa8']);
    expect(playerMoveCount(line)).toBe(2);
  });

  it('asks only the first move when the line wins nothing', () => {
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    expect(puzzleLine(start, ['e4', 'e5', 'Nf3']).map((m) => m.san)).toEqual(['e4']);
  });

  it('follows a quiet move through to the capture it sets up', () => {
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const line = puzzleLine(start, ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3']);
    expect(line.map((m) => m.san)).toEqual(['e4', 'd5', 'exd5']);
    // From a real game: Be6 prepares the fork dxc3.
    const fen = 'r3kbnr/pppq2pp/2n2p2/4p3/3pP1b1/1P1P1N1P/PBPNBPP1/R2QK2R b KQkq - 0 8';
    const real = puzzleLine(fen, ['Be6', 'c3', 'dxc3', 'Bxc3', 'Bb4', 'Bb2']);
    expect(real.map((m) => m.san)).toEqual(['Be6', 'c3', 'dxc3']);
  });

  it('follows a forcing sacrifice through to the fork', () => {
    // Nd6+ gives up the knight; the fork on the next move is the point.
    const fen = 'r1b1k3/4pp2/8/8/2N5/8/8/4K3 w - - 0 1';
    const line = puzzleLine(fen, ['Nd6+', 'exd6', 'Kd2', 'Kd7']);
    expect(line.map((m) => m.san)).toEqual(['Nd6+']);
    const forcing = puzzleLine('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', [
      'Nc7+',
      'Kd8',
      'Nxa8',
      'Kc8',
      'Kd2',
    ]);
    expect(forcing.map((m) => m.san)).toEqual(['Nc7+', 'Kd8', 'Nxa8']);
  });

  it('runs to mate', () => {
    expect(puzzleLine('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', ['Ra8#']).map((m) => m.san)).toEqual([
      'Ra8#',
    ]);
  });
});

describe('checkPuzzle', () => {
  it('plays the reply, then solves on the last move', () => {
    expect(checkPuzzle(fork, ['b5c7'])).toEqual({
      status: 'continue',
      reply: { san: 'Kd7', uci: 'e8d7' },
    });
    expect(checkPuzzle(fork, ['b5c7', 'c7a8'])).toEqual({ status: 'solved', alternative: false });
  });

  it('says wrong without revealing anything, and rejects illegal moves', () => {
    expect(checkPuzzle(fork, ['e1e2'])).toEqual({ status: 'wrong' });
    expect(checkPuzzle(fork, ['b5c7', 'e1e2'])).toEqual({ status: 'wrong' });
    expect(checkPuzzle(fork, ['b5b8'])).toEqual({ status: 'illegal' });
  });

  it('accepts a near-equal first move as solved, and any mating move', () => {
    expect(checkPuzzle({ ...fork, acceptableUci: ['b5c7', 'e1d2'] }, ['e1d2'])).toEqual({
      status: 'solved',
      alternative: true,
    });
    const mate = {
      fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1',
      solution: ['Ra8#'],
      acceptableUci: ['a1a8'],
    };
    expect(checkPuzzle(mate, ['a1a8'])).toEqual({ status: 'solved', alternative: false });
  });

  it('hints the piece to move next', () => {
    expect(puzzleHintStep(fork, 0, 2).square).toBe('b5');
    expect(puzzleHintStep(fork, 1, 2).square).toBe('c7');
    expect(puzzleHintStep(fork, 2, 2).square).toBeNull();
  });
});
