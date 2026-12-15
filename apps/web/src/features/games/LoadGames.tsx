import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import type { SyncResponse, SyncSource } from '@blindspot/api-contracts';
import { Icon } from '../../components/Icon';
import { api } from '../../lib/api';
import { ImportPanel } from './ImportPanel';
import { AnalyseNew } from './AnalyseNew';

const SITES: { source: SyncSource; name: string }[] = [
  { source: 'lichess', name: 'Lichess' },
  { source: 'chesscom', name: 'Chess.com' },
];

const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
    : 'never';

export function syncSummary(r: SyncResponse): string {
  if (r.fetched === 0) return 'No new finished games.';
  const parts = [`${r.imported} new game${r.imported === 1 ? '' : 's'}`];
  if (r.duplicates) parts.push(`${r.duplicates} already imported`);
  if (r.failed) parts.push(`${r.failed} could not be read`);
  if (r.queuedForAnalysis) parts.push(`${r.queuedForAnalysis} queued for analysis`);
  return `${parts.join(', ')}.`;
}

/** Close a popup on a click outside `ref` or on Escape. */
function useDismiss(open: boolean, close: () => void, ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, close, ref]);
}

/**
 * "Load games": fetch finished games from Lichess or Chess.com (only when chosen here; nothing
 * runs in the background), or paste PGN.
 */
export function LoadGames() {
  const [menu, setMenu] = useState(false);
  const [pasting, setPasting] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const qc = useQueryClient();
  const status = useQuery({ queryKey: ['sync'], queryFn: api.syncStatus });
  const sync = useMutation({
    mutationFn: (s: SyncSource) => api.sync(s),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['sync'] });
      void qc.invalidateQueries({ queryKey: ['games'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
  useDismiss(menu, () => setMenu(false), box);
  useDismiss(pasting, () => setPasting(false), dialog);
  const siteName = (s: SyncSource) => SITES.find((x) => x.source === s)!.name;

  return (
    <>
      <div className="popover-anchor" ref={box}>
        <button
          className="button"
          aria-haspopup="menu"
          aria-expanded={menu}
          onClick={() => setMenu(!menu)}
        >
          <Icon name="download" /> Load games
        </button>
        {menu && (
          <div className="popover card menu" role="menu" aria-label="Load games">
            {SITES.map(({ source, name }) => {
              const acct = status.data?.[source];
              return (
                <button
                  key={source}
                  role="menuitem"
                  className="menu-item"
                  disabled={!acct?.username || sync.isPending}
                  onClick={() => {
                    setMenu(false);
                    sync.mutate(source);
                  }}
                >
                  <strong>From {name}</strong>
                  <span className="muted small">
                    {acct
                      ? acct.username
                        ? `${acct.username} · last loaded ${when(acct.lastSyncedAt)}`
                        : 'No username set in Settings'
                      : 'Loading…'}
                  </span>
                </button>
              );
            })}
            <button
              role="menuitem"
              className="menu-item"
              onClick={() => {
                setMenu(false);
                setPasting(true);
              }}
            >
              <strong>Paste PGN</strong>
              <span className="muted small">Or choose a .pgn file</span>
            </button>
            <p className="muted small menu-foot">
              Finished games only, and only when you choose. Usernames are in{' '}
              <Link to="/settings">Settings</Link>.
            </p>
          </div>
        )}
      </div>
      {sync.variables && (
        <div className="load-status" role="status">
          {sync.isPending && (
            <span className="muted">Loading finished games from {siteName(sync.variables)}…</span>
          )}
          {sync.isSuccess && (
            <span>
              {siteName(sync.variables)}: {syncSummary(sync.data)}
              <AnalyseNew ids={sync.data.toAnalyse} />
            </span>
          )}
          {sync.isError && <span className="error">{sync.error.message}</span>}
        </div>
      )}
      {/* A portal: cards keep a transform from their entrance animation, which would
          otherwise confine a fixed-position overlay to the card. */}
      {pasting &&
        createPortal(
          <div className="modal-backdrop">
            <div ref={dialog} role="dialog" aria-label="Paste PGN" className="modal">
              <ImportPanel onClose={() => setPasting(false)} />
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
