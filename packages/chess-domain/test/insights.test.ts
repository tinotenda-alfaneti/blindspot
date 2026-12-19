import { describe, expect, it } from 'vitest';
import {
  accuracyValue,
  addAccuracy,
  emptyAccuracy,
  endgameKind,
  gameInsights,
  moveAccuracy,
  openingFamily,
  pawnStructure,
  tacticKind,
} from '../src/insights.js';
import type { EngineLine } from '../src/engine.js';
import { positionFromFen } from '../src/position.js';

const cp = (v: number, pv: string[] = []): EngineLine => ({ pv, cp: v, mate: null });
const board = (fen: string) => positionFromFen(fen).board;

describe('moveAccuracy', () => {
  it('is 100 for no loss and falls with the win-chance drop', () => {
    expect(moveAccuracy(0)).toBeCloseTo(100, 0);
    expect(moveAccuracy(10)).toBeGreaterThan(60);
    expect(moveAccuracy(10)).toBeLessThan(70);
    expect(moveAccuracy(100)).toBe(0);
  });

  it('weights one big blunder more than a plain mean would', () => {
    const a = emptyAccuracy();
    for (let i = 0; i < 9; i++) addAccuracy(a, 100);
    addAccuracy(a, 0);
    const v = accuracyValue(a)!;
    expect(v).toBeLessThan(90);
    expect(v).toBeGreaterThan(70);
    expect(accuracyValue(emptyAccuracy())).toBeNull();
  });
});

describe('pawnStructure', () => {
  it('reads the centre files', () => {
    expect(pawnStructure(board('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'))).toBe(
      'semi_open',
    );
    expect(
      pawnStructure(board('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2')),
    ).toBe('closed');
    expect(pawnStructure(board('4k3/ppp2ppp/8/8/8/8/PPP2PPP/4K3 w - - 0 1'))).toBe('open');
  });
});

describe('endgameKind', () => {
  it('names the ending by the pieces left', () => {
    expect(endgameKind(board('8/8/4k3/8/8/4K3/4P3/8 w - - 0 1'))).toBe('pawn');
    expect(endgameKind(board('r7/8/4k3/8/8/4K3/4P3/R7 w - - 0 1'))).toBe('rook');
    expect(endgameKind(board('8/8/4k3/5n2/8/4K3/4P3/2B5 w - - 0 1'))).toBe('minor');
    expect(endgameKind(board('r7/8/4k3/8/8/4K3/4P3/2B5 w - - 0 1'))).toBe('other');
  });
});

describe('tacticKind', () => {
  it('finds mates, free pieces and forks; nothing without a gain', () => {
    const fen = '4k3/8/8/3q4/8/8/8/3QK3 w - - 0 1';
    expect(tacticKind(fen, { pv: ['d1d5'], cp: null, mate: 2 }, 'white')).toBe('checkmate');
    expect(tacticKind(fen, cp(900, ['d1d5', 'e8e7']), 'white')).toBe('free_piece');
    expect(tacticKind(fen, cp(0, ['e1e2', 'e8e7']), 'white')).toBeNull();
    const fork = 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1';
    expect(tacticKind(fork, cp(500, ['b5c7', 'e8d7', 'c7a8']), 'white')).toBe('fork');
  });
});

describe('gameInsights', () => {
  // Black puts the queen en prise; White either takes it or doesn't.
  const positions = (whiteMove: string, fen2: string) => [
    { ply: 0, fen: '4k3/8/8/8/3q4/8/8/3QK3 b - - 0 1', moveUci: null },
    { ply: 1, fen: '4k3/8/8/3q4/8/8/8/3QK3 w - - 1 2', moveUci: 'd4d5' },
    { ply: 2, fen: fen2, moveUci: whiteMove },
  ];
  const evals = new Map<number, EngineLine[]>([
    [0, [cp(0, ['d4d3'])]],
    [1, [cp(900, ['d1d5', 'e8e7']), cp(0, ['e1e2'])]],
    [2, [cp(900, ['e8e7'])]],
  ]);

  it('records a found chance, the move accuracy and the endgame entry', () => {
    const g = gameInsights({
      player: 'white',
      positions: positions('d1d5', '4k3/8/8/3Q4/8/8/8/4K3 b - - 0 2'),
      evals,
    });
    expect(g.chances).toEqual([{ ply: 2, kind: 'free_piece', found: true, bestSan: 'Qxd5' }]);
    expect(g.allowed).toEqual([]);
    expect(g.moves).toHaveLength(1);
    expect(g.moves[0]).toMatchObject({ ply: 2, phase: 'endgame', endgame: 'queen' });
    expect(g.moves[0]!.accuracy).toBeCloseTo(100, 0);
    expect(g.endgameEntry).toEqual({ ply: 0, win: 50 });
  });

  it('records a missed chance, and the same chance as allowed for the other side', () => {
    const missed = positions('e1e2', '4k3/8/8/3q4/8/8/4K3/3Q4 b - - 2 2');
    const g = gameInsights({ player: 'white', positions: missed, evals });
    expect(g.chances[0]).toMatchObject({ kind: 'free_piece', found: false });
    expect(g.moves[0]!.accuracy).toBeLessThan(20);
    const b = gameInsights({ player: 'black', positions: missed, evals });
    expect(b.allowed[0]).toMatchObject({ kind: 'free_piece', found: false });
    expect(b.chances).toEqual([]);
  });
});

describe('openingFamily', () => {
  it('keeps the name before the first variation', () => {
    expect(openingFamily('Italian Game: Two Knights Defense, Modern')).toBe('Italian Game');
    expect(openingFamily('French Defense')).toBe('French Defense');
    expect(openingFamily('Bishops Opening Berlin Defense')).toBe('Bishops Opening');
    expect(openingFamily('Sicilian Defense Najdorf Variation')).toBe('Sicilian Defense');
    expect(openingFamily('Ruy Lopez: Berlin Defense')).toBe('Ruy Lopez');
  });
});
