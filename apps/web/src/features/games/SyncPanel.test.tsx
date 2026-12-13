import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { SyncPanel } from './SyncPanel';

afterEach(() => vi.unstubAllGlobals());

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('SyncPanel', () => {
  it('syncs only when pressed and reports the result', async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url === '/api/v1/sync/status'
        ? json({
            lichess: { username: 'th3atarist', lastSyncedAt: null },
            chesscom: { username: '', lastSyncedAt: null },
          })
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
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <SyncPanel />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const button = await screen.findByRole('button', { name: 'Sync Lichess' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(
      (screen.getByRole('button', { name: 'Sync Chess.com' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.click(button);
    expect(await screen.findByText('2 new games, 1 already imported.')).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/sync/lichess',
      expect.objectContaining({ method: 'POST' }),
    );
  });
});
