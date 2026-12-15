import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import type { GameSummary } from '@blindspot/api-contracts';
import { renderPage, serveApi } from '../../helpers';
import { GamesPage } from '../../../src/features/games/GamesPage';

afterEach(() => vi.unstubAllGlobals());

const game = (id: string, analysisStatus: GameSummary['analysisStatus']): GameSummary => ({
  id,
  white: 'th3atarist',
  black: `rival-${id}`,
  result: '1-0',
  source: 'lichess',
  playedAt: '2026-12-13T10:00:00.000Z',
  importedAt: '2026-12-13T10:00:00.000Z',
  eco: null,
  opening: 'Italian Game',
  timeControl: '600+5',
  playerColor: 'white',
  plies: 40,
  firstMove: 'e4',
  analysisStatus,
});

describe('GamesPage', () => {
  it('ticks analysed games and analyses an unanalysed one after confirming', async () => {
    const fetch = serveApi({
      '/analyse': { analysisId: 'a1', status: 'queued' },
      '/sync/status': {
        lichess: { username: 'th3atarist', lastSyncedAt: null },
        chesscom: { username: '', lastSyncedAt: null },
      },
      '/games': { games: [game('g1', 'done'), game('g2', null)], total: 2 },
    });
    renderPage(<GamesPage />);
    expect(await screen.findByRole('img', { name: 'Analysed' })).toBeTruthy();
    expect(screen.queryByText('Not analysed')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Not analysed: analyse it' }));
    // Nothing runs until the dialog is confirmed.
    expect(screen.getByRole('alertdialog', { name: 'Analyse this game?' })).toBeTruthy();
    expect(fetch.mock.calls.some((c) => String(c[0]).includes('/analyse'))).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Analyse' }));
    await vi.waitFor(() =>
      expect(fetch.mock.calls.some((c) => String(c[0]).endsWith('/games/g2/analyse'))).toBe(true),
    );
    await vi.waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('cancelling the dialog starts nothing', async () => {
    const fetch = serveApi({
      '/sync/status': {
        lichess: { username: '', lastSyncedAt: null },
        chesscom: { username: '', lastSyncedAt: null },
      },
      '/games': { games: [game('g2', 'failed')], total: 1 },
    });
    renderPage(<GamesPage />);
    fireEvent.click(await screen.findByRole('button', { name: /Analysis failed/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(fetch.mock.calls.some((c) => String(c[0]).includes('/analyse'))).toBe(false);
  });
});
