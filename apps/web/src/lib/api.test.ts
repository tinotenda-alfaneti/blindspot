import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from './api';

function mockFetch(status: number, body: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body), { status })),
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('api client', () => {
  it('parses readiness including 503 bodies', async () => {
    mockFetch(503, { status: 'unavailable', database: 'down', migration: null });
    await expect(api.readiness()).resolves.toMatchObject({ database: 'down' });
  });

  it('throws ApiError with the server error code', async () => {
    mockFetch(404, { error: { code: 'NOT_FOUND', message: 'nope' } });
    await expect(api.health()).rejects.toBeInstanceOf(ApiError);
  });

  it('rejects malformed responses', async () => {
    mockFetch(200, { status: 'weird' });
    await expect(api.health()).rejects.toThrow();
  });
});
