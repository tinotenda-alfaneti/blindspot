import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SystemStatus } from '../../../src/features/dashboard/SystemStatus';

function renderWith(status: number, body: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body), { status })),
  );
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <SystemStatus />
    </QueryClientProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('SystemStatus', () => {
  it('shows healthy state', async () => {
    renderWith(200, { status: 'ready', database: 'up', migration: '0001_init' });
    expect(await screen.findByRole('img', { name: /database ready/ })).toBeTruthy();
  });

  it('shows degraded state when database is down', async () => {
    renderWith(503, { status: 'unavailable', database: 'down', migration: null });
    expect(await screen.findByRole('img', { name: /database unavailable/ })).toBeTruthy();
  });
});
