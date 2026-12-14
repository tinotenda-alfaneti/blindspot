import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import type { PuzzleStatusResponse } from '@chesslab/api-contracts';
import { FakeBoard, renderPage, serveApi } from '../../test/helpers';
import { PuzzlesPage } from './PuzzlesPage';

vi.mock('../../components/Board', () => ({ Board: FakeBoard }));
afterEach(() => vi.unstubAllGlobals());

const status = (installed: number): PuzzleStatusResponse => ({
  installed,
  rating: 1000,
  attempts: 0,
  recentRate: null,
  reviewsDue: 0,
  focusThemes: [{ theme: 'fork', label: 'Fork' }],
  themeStats: [],
  sets: [],
});

describe('PuzzlesPage', () => {
  it('explains how to set up the puzzle library', async () => {
    serveApi({ '/puzzles': status(0) });
    renderPage(<PuzzlesPage />);
    expect(await screen.findByText('Set up the puzzle library')).toBeTruthy();
    expect(screen.getByText(/npm run puzzles:import/)).toBeTruthy();
  });

  it('plays the opponent move, checks each step and reports the result', async () => {
    const fetch = serveApi({
      '/puzzles/next': {
        puzzle: {
          id: '00sHx',
          fen: 'q3k1nr/1pp1nQpp/3p4/1P2p3/4P3/B1PP1b2/B5PP/5K2 b k - 0 17',
          lastMove: 'e8d7',
          side: 'white',
          playerMoves: 2,
          mode: 'focus',
          setId: null,
          cycle: null,
          index: null,
          setSize: null,
        },
        reason: null,
      },
      '/check': (_u, init) =>
        JSON.parse(String(init?.body)).moves.length === 1
          ? { status: 'continue', reply: { uci: 'd7d8', san: 'Kd8' } }
          : { status: 'solved', alternative: false },
      '/puzzles/attempts': {
        solutionSan: ['Be6+', 'Kd8', 'Qf8#'],
        startFen: 'q5nr/1ppknQpp/3p4/1P2p3/4P3/B1PP1b2/B5PP/5K2 w - - 1 18',
        themes: [{ theme: 'mateIn2', label: 'Mate in 2' }],
        puzzleRating: 1760,
        ratingBefore: 1000,
        ratingAfter: 1001,
        gameUrl: '',
        nextReviewDays: null,
      },
      '/puzzles': status(10),
    });
    renderPage(<PuzzlesPage />);
    expect(await screen.findByText(/find the best 2-move sequence/)).toBeTruthy();
    const play = (uci: string) => {
      fireEvent.change(screen.getByLabelText('move'), { target: { value: uci } });
      fireEvent.click(screen.getByRole('button', { name: 'play' }));
    };
    await vi.waitFor(
      () =>
        expect((screen.getByRole('button', { name: 'play' }) as HTMLButtonElement).disabled).toBe(
          false,
        ),
      { timeout: 2000 },
    );
    play('a2e6');
    expect(await screen.findByText(/Good. Kd8/)).toBeTruthy();
    await vi.waitFor(
      () =>
        expect((screen.getByRole('button', { name: 'play' }) as HTMLButtonElement).disabled).toBe(
          false,
        ),
      { timeout: 2000 },
    );
    play('f7f8');
    expect(await screen.findByText('Solved!')).toBeTruthy();
    expect(screen.getByText(/your rating 1001 \(\+1\)/)).toBeTruthy();
    const body = JSON.parse(
      String(fetch.mock.calls.find((c) => String(c[0]).includes('/attempts'))![1]!.body),
    );
    expect(body).toMatchObject({ puzzleId: '00sHx', mode: 'focus', solved: true });
  });
});
