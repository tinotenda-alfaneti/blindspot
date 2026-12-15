import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ImportPanel } from '../../../src/features/games/ImportPanel';

afterEach(() => vi.unstubAllGlobals());

describe('ImportPanel', () => {
  it('submits PGN and shows a summary including failed games', async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            imported: 1,
            duplicates: 0,
            failed: 1,
            results: [
              { index: 0, status: 'imported', gameId: 'x', label: 'a vs b' },
              { index: 1, status: 'failed', label: 'c vs d', error: 'Illegal move 2. Ke3' },
            ],
          }),
          { status: 201 },
        ),
    );
    vi.stubGlobal('fetch', fetchMock);
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ImportPanel />
      </QueryClientProvider>,
    );
    fireEvent.change(screen.getByLabelText('PGN'), { target: { value: '1. e4 *' } });
    fireEvent.click(screen.getByRole('button', { name: 'Import' }));
    expect(await screen.findByText(/1 imported/)).toBeTruthy();
    expect(screen.getByText(/Illegal move 2. Ke3/)).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/games/import',
      expect.objectContaining({ method: 'POST' }),
    );
  });
});
