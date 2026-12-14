import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { FakeBoard, renderPage, serveApi } from '../../test/helpers';
import { StudyPage } from './StudyPage';

vi.mock('../../components/Board', () => ({ Board: FakeBoard }));
afterEach(() => vi.unstubAllGlobals());

const game = {
  id: 'g1',
  title: 'Logical Chess, game 1',
  side: 'white',
  total: 3,
  bestMatched: null,
  lastMatched: null,
  attempts: 0,
  updatedAt: '2026-12-01T00:00:00.000Z',
};

describe('StudyPage', () => {
  it('scores each guess against the game move', async () => {
    const fetch = serveApi({
      '/study/g1/result': { ...game, bestMatched: 2, lastMatched: 2, attempts: 1 },
      '/study/g1': { ...game, pgn: '1. e4 e5 2. Nf3 Nc6 3. Bb5 *' },
      '/study': { games: [game] },
    });
    renderPage(<StudyPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Play' }));
    const play = async (uci: string) => {
      await vi.waitFor(
        () =>
          expect((screen.getByRole('button', { name: 'play' }) as HTMLButtonElement).disabled).toBe(
            false,
          ),
        { timeout: 2000 },
      );
      fireEvent.change(screen.getByLabelText('move'), { target: { value: uci } });
      fireEvent.click(screen.getByRole('button', { name: 'play' }));
    };
    await play('e2e4');
    expect(screen.getByText(/e4: the game move/)).toBeTruthy();
    await play('g1h3');
    expect(screen.getByText(/The game went Nf3 \(you chose Nh3\)/)).toBeTruthy();
    await play('f1b5');
    expect(await screen.findByText('2 of 3 guessed (67%)')).toBeTruthy();
    expect(screen.getByText(/2\. Nf3 \(you chose Nh3\)/)).toBeTruthy();
    await vi.waitFor(() =>
      expect(fetch.mock.calls.some((c) => String(c[0]).includes('/result'))).toBe(true),
    );
  });
});
