import { useState, type ReactNode } from 'react';
import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { vi } from 'vitest';

/** A stand-in board: shows the FEN and lets a test type any move in UCI. */
export function FakeBoard({
  fen,
  interactive,
  onMove,
}: {
  fen: string;
  interactive?: boolean;
  onMove?: (uci: string) => void;
}) {
  const [uci, setUci] = useState('');
  return (
    <div data-testid="board" data-fen={fen}>
      <input aria-label="move" value={uci} onChange={(e) => setUci(e.target.value)} />
      <button disabled={!interactive} onClick={() => onMove?.(uci)}>
        play
      </button>
    </div>
  );
}

type Handler = (url: string, init?: RequestInit) => unknown;

/** Route fetch calls by URL fragment: the first matching key answers with JSON. */
export function serveApi(routes: Record<string, Handler | object>) {
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const key = Object.keys(routes).find((k) => url.includes(k));
    if (!key)
      return new Response(JSON.stringify({ error: { code: 'X', message: url } }), { status: 404 });
    const r = routes[key]!;
    return new Response(JSON.stringify(typeof r === 'function' ? (r as Handler)(url, init) : r));
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

export const renderPage = (ui: ReactNode) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
