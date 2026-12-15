import { z } from 'zod';

export const SyncSource = z.enum(['lichess', 'chesscom']);
export type SyncSource = z.infer<typeof SyncSource>;

export const SyncSourceStatus = z.object({
  username: z.string(),
  lastSyncedAt: z.string().nullable(),
});

export const SyncStatus = z.object({
  lichess: SyncSourceStatus,
  chesscom: SyncSourceStatus,
});
export type SyncStatus = z.infer<typeof SyncStatus>;

export const SyncResponse = z.object({
  source: SyncSource,
  /** Finished standard games received from the site (before dedupe). */
  fetched: z.number().int(),
  /** Games skipped because they were unfinished or a chess variant. */
  skipped: z.number().int(),
  imported: z.number().int(),
  duplicates: z.number().int(),
  failed: z.number().int(),
  queuedForAnalysis: z.number().int(),
  /** New games worth analysing: in the counted time classes and not analysed or queued. */
  toAnalyse: z.array(z.string()),
  lastSyncedAt: z.string(),
});
export type SyncResponse = z.infer<typeof SyncResponse>;
