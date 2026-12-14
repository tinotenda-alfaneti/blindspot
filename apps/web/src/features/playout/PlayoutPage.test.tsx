import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { FakeBoard, renderPage, serveApi } from '../../test/helpers';
import { PlayoutPage } from './PlayoutPage';

vi.mock('../../components/Board', () => ({ Board: FakeBoard }));
afterEach(() => vi.unstubAllGlobals());

const drill = {
  id: 'kq-k',
  title: 'Queen and king vs king',
  fen: '8/8/8/3k4/8/8/8/2Q1K3 w - - 0 1',
  side: 'white',
  goal: 'mate',
  moveLimit: 30,
  idea: 'Shrink the box.',
  level: 1,
  tries: 0,
  successes: 0,
};

describe('PlayoutPage', () => {
  it('plays a drill against the engine until the verdict, then records it', async () => {
    let moves = 0;
    const fetch = serveApi({
      '/playouts/move': () =>
        ++moves === 1
          ? {
              reply: { uci: 'd5e4', san: 'Ke4' },
              fen: '8/8/8/8/4k3/2Q5/8/4K3 w - - 2 2',
              playerWin: 100,
              verdict: { status: 'continue', reason: null },
            }
          : {
              reply: null,
              fen: '8/8/8/8/4k3/8/8/4K3 b - - 0 2',
              playerWin: null,
              verdict: {
                status: 'fail',
                reason: 'Draw by insufficient material. The win slipped away.',
              },
            },
      '/playouts': (_u: string, init?: RequestInit) =>
        init?.method === 'POST' ? { id: 'p1' } : { drills: [drill], fromGames: [] },
    });
    renderPage(<PlayoutPage />);
    expect(await screen.findByText('Queen and king vs king')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    expect(screen.getByText('Checkmate within 30 moves.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('move'), { target: { value: 'c1c3' } });
    fireEvent.click(screen.getByRole('button', { name: 'play' }));
    expect(await screen.findByText(/Move 1 of 30/)).toBeTruthy();
    expect(screen.getByTestId('board').dataset.fen).toBe('8/8/8/8/4k3/2Q5/8/4K3 w - - 2 2');
    fireEvent.change(screen.getByLabelText('move'), { target: { value: 'c3c2' } });
    fireEvent.click(screen.getByRole('button', { name: 'play' }));
    expect(await screen.findByText('Not this time.')).toBeTruthy();
    await vi.waitFor(() =>
      expect(
        fetch.mock.calls.some((c) => c[0] === '/api/v1/playouts' && c[1]?.method === 'POST'),
      ).toBe(true),
    );
  });
});
