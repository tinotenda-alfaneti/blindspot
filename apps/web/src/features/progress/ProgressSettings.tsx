import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AnalyticsOverview, Settings, TimeClass } from '@blindspot/api-contracts';
import { Icon } from '../../components/Icon';
import { api } from '../../lib/api';
import { TIME_CLASSES } from '../../lib/labels';

/** A cog next to the Progress title: which games count, saved as soon as you tick a box. */
export function ProgressSettings({ o }: { o: AnalyticsOverview }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const qc = useQueryClient();
  const settings = useQuery({ queryKey: ['settings'], queryFn: api.settings, enabled: open });
  const save = useMutation({
    mutationFn: api.saveSettings,
    onSuccess: (s) => {
      qc.setQueryData(['settings'], s);
      // Scope changes nearly every number in the app, so refresh everything else.
      void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'settings' });
    },
  });

  // Close on a click outside or Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const s: Settings | undefined = save.variables ?? settings.data;
  const toggle = (tc: TimeClass, on: boolean) => {
    if (!s) return;
    save.mutate({
      ...s,
      timeClasses: on ? [...s.timeClasses, tc] : s.timeClasses.filter((x) => x !== tc),
    });
  };
  const notAnalysed = o.games.total - o.games.analysed;

  return (
    <div className="popover-anchor" ref={box}>
      <button
        type="button"
        className="icon-button cog"
        aria-label="Progress settings"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Icon name="settings" />
      </button>
      {open && (
        <div className="popover card" role="dialog" aria-label="Progress settings">
          <h3>Games that count</h3>
          {!s ? (
            <p className="muted small">Loading…</p>
          ) : (
            TIME_CLASSES.map(([tc, label]) => (
              <label key={tc} className="check">
                <input
                  type="checkbox"
                  checked={s.timeClasses.includes(tc)}
                  disabled={
                    save.isPending || (s.timeClasses.length === 1 && s.timeClasses.includes(tc))
                  }
                  onChange={(e) => toggle(tc, e.target.checked)}
                />
                {label}
              </label>
            ))
          )}
          {save.isError && <p className="error small">{save.error.message}</p>}
          <p className="muted small popover-foot">
            {o.games.analysed} analysed game{o.games.analysed === 1 ? '' : 's'} count
            {o.scope.excludedGames > 0 && <>, {o.scope.excludedGames} left out</>}
            {notAnalysed > 0 && (
              <>
                , {notAnalysed} not analysed yet
                {o.games.pendingAnalyses > 0 && ` (${o.games.pendingAnalyses} in the queue)`}
              </>
            )}
            . Trends group games in tens.
          </p>
        </div>
      )}
    </div>
  );
}
