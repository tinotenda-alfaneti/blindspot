import { describe, expect, it } from 'vitest';
import {
  fetchChesscomPgns,
  fetchLichessPgn,
  SyncError,
  USER_AGENT,
  type FetchLike,
} from '../../../src/modules/sync/clients.js';
import { isFinishedStandardGame } from '../../../src/modules/sync/service.js';

type Routes = Record<string, { status?: number; body: unknown }>;

/** A fake fetch that serves canned responses and records every URL and header it was asked for. */
function fakeFetch(routes: Routes) {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const fetch: FetchLike = async (url, init) => {
    calls.push({ url, headers: init?.headers ?? {} });
    const r = routes[url.split('?')[0]!];
    const status = r ? (r.status ?? 200) : 404;
    const body = r?.body ?? '';
    return {
      ok: status >= 200 && status < 300,
      status,
      text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
      json: async () => body,
    };
  };
  return { fetch, calls };
}

const pgn = (result: string, extra = '') =>
  `[Event "x"]\n[White "a"]\n[Black "b"]\n[Result "${result}"]\n${extra}\n1. e4 e5 ${result}\n`;

describe('lichess client', () => {
  it('asks for finished games only, with clocks, since the given time', async () => {
    const { fetch, calls } = fakeFetch({
      'https://lichess.org/api/games/user/th3atarist': { body: pgn('1-0') },
    });
    const text = await fetchLichessPgn(fetch, 'th3atarist', 1_700_000_000_000);
    expect(text).toContain('1. e4');
    const url = new URL(calls[0]!.url);
    expect(url.searchParams.get('ongoing')).toBe('false');
    expect(url.searchParams.get('finished')).toBe('true');
    expect(url.searchParams.get('clocks')).toBe('true');
    expect(url.searchParams.get('since')).toBe('1700000000000');
    expect(calls[0]!.headers.Accept).toBe('application/x-chess-pgn');
    expect(calls[0]!.headers['User-Agent']).not.toMatch(/@/);
  });

  it('omits since on a first sync and maps HTTP errors', async () => {
    const { fetch, calls } = fakeFetch({
      'https://lichess.org/api/games/user/slow': { status: 429, body: '' },
    });
    await expect(fetchLichessPgn(fetch, 'nobody', null)).rejects.toMatchObject({
      code: 'USER_NOT_FOUND',
    });
    expect(new URL(calls[0]!.url).searchParams.has('since')).toBe(false);
    await expect(fetchLichessPgn(fetch, 'slow', null)).rejects.toBeInstanceOf(SyncError);
    await expect(fetchLichessPgn(fetch, 'slow', null)).rejects.toMatchObject({
      code: 'RATE_LIMITED',
    });
  });
});

describe('client identity', () => {
  it('does not look like a crawler or bare HTTP library to Lichess', () => {
    // From lila's HttpFilter crawler list; a match turns the games export into a 404.
    const crawler =
      /bot\/|Bot\/|HeadlessChrome|okhttp|axios|undici|wget|curl|python-requests|aiohttp|python-urllib|python-httpx|Bot|bot|Spider|spider|crawler|Crawler/;
    expect(USER_AGENT).not.toMatch(crawler);
  });

  it('explains a 403 from bot protection', async () => {
    const fetch: FetchLike = async () => ({
      ok: false,
      status: 403,
      text: async () => '',
      json: async () => ({}),
    });
    await expect(fetchLichessPgn(fetch, 'th3atarist', null)).rejects.toThrow(/bot protection/);
  });
});

describe('chess.com client', () => {
  const base = 'https://api.chess.com/pub/player/theatarist263/games';

  it('reads only archives that can hold new games and drops variants', async () => {
    const { fetch, calls } = fakeFetch({
      [`${base}/archives`]: {
        body: {
          archives: [
            `${base}/2026/10`,
            `${base}/2026/11`,
            `${base}/2026/12`,
            'https://evil.example/pub/player/x/games/2026/12',
          ],
        },
      },
      [`${base}/2026/11`]: {
        body: {
          games: [
            { pgn: pgn('1-0'), end_time: Date.UTC(2026, 10, 1) / 1000, rules: 'chess' },
            { pgn: pgn('0-1'), end_time: Date.UTC(2026, 10, 20) / 1000, rules: 'chess' },
          ],
        },
      },
      [`${base}/2026/12`]: {
        body: {
          games: [
            { pgn: pgn('1-0'), end_time: Date.UTC(2026, 11, 2) / 1000, rules: 'chess960' },
            { pgn: pgn('1/2-1/2'), end_time: Date.UTC(2026, 11, 3) / 1000, rules: 'chess' },
          ],
        },
      },
    });
    const r = await fetchChesscomPgns(fetch, 'theAtarist263', Date.UTC(2026, 10, 10));
    expect(calls.map((c) => c.url)).toEqual([
      `${base}/archives`,
      `${base}/2026/11`,
      `${base}/2026/12`,
    ]);
    expect(r.pgns).toHaveLength(2);
    expect(r.skipped).toBe(1);
  });
});

describe('isFinishedStandardGame', () => {
  it('keeps decided standard games and drops unfinished or variant games', () => {
    expect(isFinishedStandardGame(pgn('1-0'))).toBe(true);
    expect(isFinishedStandardGame(pgn('1/2-1/2', '[Variant "Standard"]'))).toBe(true);
    expect(isFinishedStandardGame(pgn('*'))).toBe(false);
    expect(isFinishedStandardGame(pgn('1-0', '[Variant "Chess960"]'))).toBe(false);
  });
});
