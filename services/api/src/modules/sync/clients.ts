/**
 * Clients for the free, public, unauthenticated game-export APIs of Lichess and Chess.com.
 * They are only ever called when the user presses "Sync"; nothing here runs on a schedule.
 */

export type FetchLike = (
  url: string,
  init?: { headers?: Record<string, string>; signal?: AbortSignal },
) => Promise<Pick<Response, 'ok' | 'status' | 'text' | 'json'>>;

export type SyncErrorCode = 'USER_NOT_FOUND' | 'RATE_LIMITED' | 'UPSTREAM';

export class SyncError extends Error {
  constructor(
    public code: SyncErrorCode,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Generic client identity: no personal details are sent to either site. It must not look like a
 * crawler or a bare HTTP library: Lichess answers the games export with 404 to user agents that
 * match its crawler list (which includes curl, wget, axios, undici, okhttp and anything with bot/).
 */
export const USER_AGENT = 'Blindspot (self-hosted, open source)';
const TIMEOUT_MS = 120_000;

async function get(fetch: FetchLike, url: string, accept: string, site: string, user: string) {
  let res;
  try {
    res = await fetch(url, {
      headers: { Accept: accept, 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    throw new SyncError('UPSTREAM', `Could not reach ${site}: ${(err as Error).message}`);
  }
  if (res.status === 404) throw new SyncError('USER_NOT_FOUND', `${site} has no user "${user}"`);
  if (res.status === 403) {
    throw new SyncError(
      'UPSTREAM',
      `${site} refused the request (HTTP 403), probably its bot protection. Try again later, or download your games as PGN on ${site} and import the file.`,
    );
  }
  if (res.status === 429) {
    throw new SyncError('RATE_LIMITED', `${site} is rate limiting requests; try again in a minute`);
  }
  if (!res.ok) throw new SyncError('UPSTREAM', `${site} answered with HTTP ${res.status}`);
  return res;
}

/**
 * Lichess: finished games (ongoing=false) created since `sinceMs`, as PGN with clocks.
 * https://lichess.org/api#tag/Games/operation/apiGamesUser
 */
export async function fetchLichessPgn(
  fetch: FetchLike,
  username: string,
  sinceMs: number | null,
): Promise<string> {
  const q = new URLSearchParams({
    clocks: 'true',
    opening: 'true',
    ongoing: 'false',
    finished: 'true',
  });
  if (sinceMs !== null) q.set('since', String(Math.max(0, Math.floor(sinceMs))));
  const url = `https://lichess.org/api/games/user/${encodeURIComponent(username)}?${q}`;
  const res = await get(fetch, url, 'application/x-chess-pgn', 'Lichess', username);
  return res.text();
}

interface ChesscomGame {
  pgn?: string;
  end_time?: number;
  rules?: string;
}

const ARCHIVE_RE = /^https:\/\/api\.chess\.com\/pub\/player\/[^/]+\/games\/(\d{4})\/(\d{2})$/;

/**
 * Chess.com: monthly archives only hold finished games. Fetch the months that can contain games
 * ending at or after `sinceMs`, one request at a time (Chess.com asks for serial access).
 * https://www.chess.com/news/view/published-data-api
 */
export async function fetchChesscomPgns(
  fetch: FetchLike,
  username: string,
  sinceMs: number | null,
): Promise<{ pgns: string[]; skipped: number }> {
  const user = encodeURIComponent(username.toLowerCase());
  const index = (await (
    await get(
      fetch,
      `https://api.chess.com/pub/player/${user}/games/archives`,
      'application/json',
      'Chess.com',
      username,
    )
  ).json()) as { archives?: unknown };
  const archives = Array.isArray(index.archives) ? index.archives : [];

  const since = sinceMs === null ? null : new Date(sinceMs);
  const fromMonth = since ? since.getUTCFullYear() * 12 + since.getUTCMonth() : -1;

  const pgns: string[] = [];
  let skipped = 0;
  for (const url of archives) {
    // Only follow archive links that point back at the Chess.com API.
    const m = typeof url === 'string' ? ARCHIVE_RE.exec(url) : null;
    if (!m) continue;
    if (Number(m[1]) * 12 + Number(m[2]) - 1 < fromMonth) continue;
    const body = (await (
      await get(fetch, url as string, 'application/json', 'Chess.com', username)
    ).json()) as { games?: ChesscomGame[] };
    for (const g of body.games ?? []) {
      if (sinceMs !== null && (g.end_time ?? 0) * 1000 < sinceMs) continue;
      if (g.rules !== 'chess' || !g.pgn) {
        skipped++;
        continue;
      }
      pgns.push(g.pgn);
    }
  }
  return { pgns, skipped };
}
