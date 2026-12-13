import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import type { SyncResponse, SyncSource } from '@chesslab/api-contracts';
import { api } from '../../lib/api';

const SITES: { source: SyncSource; name: string }[] = [
  { source: 'lichess', name: 'Lichess' },
  { source: 'chesscom', name: 'Chess.com' },
];

const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
    : 'never';

function summary(r: SyncResponse): string {
  if (r.fetched === 0) return 'No new finished games.';
  const parts = [`${r.imported} new game${r.imported === 1 ? '' : 's'}`];
  if (r.duplicates) parts.push(`${r.duplicates} already imported`);
  if (r.failed) parts.push(`${r.failed} could not be read`);
  if (r.queuedForAnalysis) parts.push(`${r.queuedForAnalysis} queued for analysis`);
  return `${parts.join(', ')}.`;
}

/** Manual sync: games are fetched only when a button is pressed, and only finished ones. */
export function SyncPanel() {
  const status = useQuery({ queryKey: ['sync'], queryFn: api.syncStatus });
  return (
    <div className="card">
      <h2>Sync from your accounts</h2>
      <p className="muted">
        Fetches your finished games only when you press Sync. Nothing runs in the background, and
        games in progress are never requested.
      </p>
      {status.isError && <p className="error">{status.error.message}</p>}
      {status.data &&
        SITES.map((s) => (
          <SyncRow
            key={s.source}
            source={s.source}
            name={s.name}
            username={status.data[s.source].username}
            lastSyncedAt={status.data[s.source].lastSyncedAt}
          />
        ))}
    </div>
  );
}

function SyncRow(props: {
  source: SyncSource;
  name: string;
  username: string;
  lastSyncedAt: string | null;
}) {
  const qc = useQueryClient();
  const sync = useMutation({
    mutationFn: () => api.sync(props.source),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['sync'] });
      void qc.invalidateQueries({ queryKey: ['games'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  return (
    <div className="sync-row">
      <div>
        <strong>{props.name}</strong>{' '}
        {props.username ? (
          <span className="muted">
            {props.username} · last synced {when(props.lastSyncedAt)}
          </span>
        ) : (
          <span className="muted">
            no username set · <Link to="/settings">Settings</Link>
          </span>
        )}
        <div role="status">
          {sync.isPending && <span className="muted">Fetching finished games…</span>}
          {sync.isSuccess && <span>{summary(sync.data)}</span>}
          {sync.isError && <span className="error">{sync.error.message}</span>}
        </div>
      </div>
      <button
        className="button secondary"
        disabled={!props.username || sync.isPending}
        onClick={() => sync.mutate()}
      >
        Sync {props.name}
      </button>
    </div>
  );
}
