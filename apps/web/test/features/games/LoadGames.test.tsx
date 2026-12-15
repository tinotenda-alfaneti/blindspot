import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { renderPage } from '../../helpers';
import { LoadGames } from '../../../src/features/games/LoadGames';

afterEach(() => vi.unstubAllGlobals());

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const status = {
  lichess: { username: 'th3atarist', lastSyncedAt: null },
  chesscom: { username: '', lastSyncedAt: null },
};

describe('LoadGames', () => {
  it('loads from a site only when chosen in the menu, and reports the result', async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url === '/api/v1/sync/status'
        ? json(status)
        : url.endsWith('/analyse')
          ? json({ analysisId: 'a', status: 'queued' }, 202)
          : json({
              source: 'lichess',
              fetched: 3,
              skipped: 0,
              imported: 2,
              duplicates: 1,
              failed: 0,
              queuedForAnalysis: 0,
              toAnalyse: ['g1', 'g2'],
              lastSyncedAt: '2026-12-13T10:00:00.000Z',
            }),
    );
    vi.stubGlobal('fetch', fetchMock);
    renderPage(<LoadGames />);
    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Load games/ }));
    const lichess = await screen.findByRole('menuitem', { name: /From Lichess.*th3atarist/ });
    const chesscom = screen.getByRole('menuitem', { name: /From Chess.com/ });
    expect((chesscom as HTMLButtonElement).disabled).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fireEvent.click(lichess);
    expect(await screen.findByText(/^Lichess: 2 new games, 1 already imported\./)).toBeTruthy();
    expect(screen.queryByRole('menu')).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/sync/lichess',
      expect.objectContaining({ method: 'POST' }),
    );

    // One confirmation analyses exactly the new games; nothing runs before it.
    const analyses = () => fetchMock.mock.calls.filter((c) => String(c[0]).endsWith('/analyse'));
    fireEvent.click(screen.getByRole('button', { name: 'Analyse them' }));
    expect(screen.getByRole('alertdialog', { name: 'Analyse the 2 new games?' })).toBeTruthy();
    expect(analyses()).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Analyse' }));
    expect(await screen.findByText(/Analysing the 2 new games/)).toBeTruthy();
    expect(analyses().map((c) => c[0])).toEqual([
      '/api/v1/games/g1/analyse',
      '/api/v1/games/g2/analyse',
    ]);
  });

  it('offers nothing to analyse when no new game needs it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url === '/api/v1/sync/status'
          ? json(status)
          : json({
              source: 'lichess',
              fetched: 1,
              skipped: 0,
              imported: 1,
              duplicates: 0,
              failed: 0,
              queuedForAnalysis: 0,
              toAnalyse: [],
              lastSyncedAt: '2026-12-13T10:00:00.000Z',
            }),
      ),
    );
    renderPage(<LoadGames />);
    fireEvent.click(screen.getByRole('button', { name: /Load games/ }));
    fireEvent.click(await screen.findByRole('menuitem', { name: /From Lichess.*th3atarist/ }));
    expect(await screen.findByText(/^Lichess: 1 new game\./)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Analyse/ })).toBeNull();
  });

  it('opens a PGN dialog from the menu and closes it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json(status)),
    );
    renderPage(<LoadGames />);
    expect(screen.queryByLabelText('PGN')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Load games/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Paste PGN/ }));
    expect(screen.getByRole('dialog', { name: 'Paste PGN' })).toBeTruthy();
    expect(screen.getByLabelText('PGN')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
