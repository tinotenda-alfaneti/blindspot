import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { renderPage } from '../../test/helpers';
import { LoadGames } from './LoadGames';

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
        : json({
            source: 'lichess',
            fetched: 3,
            skipped: 0,
            imported: 2,
            duplicates: 1,
            failed: 0,
            queuedForAnalysis: 0,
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
    expect(await screen.findByText('Lichess: 2 new games, 1 already imported.')).toBeTruthy();
    expect(screen.queryByRole('menu')).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/sync/lichess',
      expect.objectContaining({ method: 'POST' }),
    );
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
