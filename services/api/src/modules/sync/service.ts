import { DEFAULT_TIME_CLASSES, splitPgn } from '@blindspot/chess-domain';
import type { SyncResponse, SyncSource, SyncStatus } from '@blindspot/api-contracts';
import type { AnalysisLimits, DB, UserSettings } from '@blindspot/db';
import { HttpError } from '../../http.js';
import type { JobQueue } from '../analysis/queue.js';
import { requestAnalysis, worthAnalysing } from '../analysis/service.js';
import { getGame } from '../games/repository.js';
import { importPgn } from '../games/service.js';
import { getSettings, saveSettings } from '../settings/repository.js';
import { fetchChesscomPgns, fetchLichessPgn, SyncError, type FetchLike } from './clients.js';

/** Re-fetch a day before the last sync so games that ended around it are never missed. */
export const SYNC_OVERLAP_MS = 24 * 60 * 60 * 1000;
const BATCH = 500;

export interface SyncDeps {
  fetch: FetchLike;
  now?: () => Date;
  queue?: JobQueue;
  limits?: AnalysisLimits;
}

const usernameFor = (s: UserSettings, source: SyncSource) =>
  (source === 'lichess' ? s.lichessUsername : s.chesscomUsername)?.trim() ?? '';

export function syncStatus(s: UserSettings): SyncStatus {
  return {
    lichess: { username: usernameFor(s, 'lichess'), lastSyncedAt: s.sync?.lichess ?? null },
    chesscom: { username: usernameFor(s, 'chesscom'), lastSyncedAt: s.sync?.chesscom ?? null },
  };
}

const header = (pgn: string, name: string) =>
  new RegExp(`^\\[${name} "([^"]*)"\\]`, 'm').exec(pgn)?.[1];

/** Only finished games of standard chess are imported. */
export function isFinishedStandardGame(pgn: string): boolean {
  const result = header(pgn, 'Result');
  const variant = header(pgn, 'Variant');
  const finished = result === '1-0' || result === '0-1' || result === '1/2-1/2';
  const standard = !variant || variant === 'Standard';
  return finished && standard;
}

const running = new Set<SyncSource>();

/** Fetch new finished games for one source and import them through the normal import path. */
export async function syncGames(
  db: DB,
  userId: string,
  source: SyncSource,
  deps: SyncDeps,
): Promise<SyncResponse> {
  const settings = await getSettings(db, userId);
  const username = usernameFor(settings, source);
  if (!username) {
    throw new HttpError(400, 'NO_USERNAME', 'Set your username for this site in Settings first');
  }
  if (running.has(source)) {
    throw new HttpError(409, 'SYNC_RUNNING', 'A sync for this site is already running');
  }
  running.add(source);
  try {
    const startedAt = (deps.now ?? (() => new Date()))();
    const last = settings.sync?.[source];
    const sinceMs = last ? Date.parse(last) - SYNC_OVERLAP_MS : null;

    let raw: string[];
    let skipped = 0;
    try {
      if (source === 'lichess') {
        raw = splitPgn(await fetchLichessPgn(deps.fetch, username, sinceMs));
      } else {
        const r = await fetchChesscomPgns(deps.fetch, username, sinceMs);
        raw = r.pgns;
        skipped = r.skipped;
      }
    } catch (err) {
      if (err instanceof SyncError) {
        const status =
          err.code === 'USER_NOT_FOUND' ? 404 : err.code === 'RATE_LIMITED' ? 429 : 502;
        throw new HttpError(status, err.code, err.message);
      }
      throw err;
    }

    const games = raw.filter(isFinishedStandardGame);
    skipped += raw.length - games.length;

    const out: SyncResponse = {
      source,
      fetched: games.length,
      skipped,
      imported: 0,
      duplicates: 0,
      failed: 0,
      queuedForAnalysis: 0,
      toAnalyse: [],
      lastSyncedAt: startedAt.toISOString(),
    };
    const importedIds: string[] = [];
    for (let i = 0; i < games.length; i += BATCH) {
      const r = await importPgn(
        db,
        userId,
        games.slice(i, i + BATCH).join('\n\n'),
        settings,
        source,
      );
      out.imported += r.imported;
      out.duplicates += r.duplicates;
      out.failed += r.failed;
      for (const g of r.results)
        if (g.status === 'imported' && g.gameId) importedIds.push(g.gameId);
    }

    if (settings.analyseSynced && deps.queue && deps.limits) {
      for (const id of importedIds) {
        const game = await getGame(db, userId, id);
        if (!game) continue;
        await requestAnalysis(db, deps.queue, deps.limits, game);
        out.queuedForAnalysis++;
      }
    }

    out.toAnalyse = await worthAnalysing(
      db,
      userId,
      importedIds,
      settings.timeClasses ?? DEFAULT_TIME_CLASSES,
    );

    // Read settings again so a concurrent sync of the other source is not overwritten.
    const fresh = await getSettings(db, userId);
    await saveSettings(db, userId, { sync: { ...fresh.sync, [source]: out.lastSyncedAt } });
    return out;
  } finally {
    running.delete(source);
  }
}
