import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Settings, TimeClass } from '@chesslab/api-contracts';

const TIME_CLASSES: [TimeClass, string][] = [
  ['bullet', 'Bullet (under 3 min)'],
  ['blitz', 'Blitz (3–8 min)'],
  ['rapid', 'Rapid (8–25 min)'],
  ['classical', 'Classical (25 min+)'],
  ['daily', 'Daily / correspondence'],
];
import { api } from '../../lib/api';

export function SettingsPage() {
  const { data, isPending, isError, error } = useQuery({
    queryKey: ['settings'],
    queryFn: api.settings,
  });
  return (
    <section>
      <h1>Settings</h1>
      {isPending && <p className="muted">Loading…</p>}
      {isError && <p className="error">{error.message}</p>}
      {data && <SettingsForm initial={data} />}
    </section>
  );
}

function SettingsForm({ initial }: { initial: Settings }) {
  const qc = useQueryClient();
  const [form, setForm] = useState<Settings>(initial);
  const save = useMutation({
    mutationFn: api.saveSettings,
    onSuccess: (s) => {
      qc.setQueryData(['settings'], s);
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      void qc.invalidateQueries({ queryKey: ['pathways'] });
      void qc.invalidateQueries({ queryKey: ['training'] });
    },
  });

  return (
    <form
      className="card form"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(form);
      }}
    >
      <p className="muted">Used to work out which side you played and to sync your games.</p>
      <label>
        Lichess username
        <input
          value={form.lichessUsername}
          onChange={(e) => setForm({ ...form, lichessUsername: e.target.value })}
        />
      </label>
      <label>
        Chess.com username
        <input
          value={form.chesscomUsername}
          onChange={(e) => setForm({ ...form, chesscomUsername: e.target.value })}
        />
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={form.analyseSynced}
          onChange={(e) => setForm({ ...form, analyseSynced: e.target.checked })}
        />
        Analyse synced games automatically with Stockfish
      </label>
      <label>
        New exercises per day
        <input
          type="number"
          min={1}
          max={50}
          value={form.newPerDay}
          onChange={(e) =>
            setForm({ ...form, newPerDay: Math.min(50, Math.max(1, Number(e.target.value) || 1)) })
          }
        />
        <span className="muted small">
          Reviews of exercises you've already seen always come first. New ones start with your
          biggest weaknesses.
        </span>
      </label>
      <fieldset className="time-classes">
        <legend>Games that count in Progress, Learn and “Analyse all”</legend>
        <p className="muted small">
          Estimated length is base time + 40 × increment, as Lichess counts it. Blitz is too rushed
          to calculate and daily too slow to miss things, so they are off by default.
        </p>
        {TIME_CLASSES.map(([tc, label]) => (
          <label key={tc} className="check">
            <input
              type="checkbox"
              checked={form.timeClasses.includes(tc)}
              disabled={form.timeClasses.length === 1 && form.timeClasses.includes(tc)}
              onChange={(e) =>
                setForm({
                  ...form,
                  timeClasses: e.target.checked
                    ? [...form.timeClasses, tc]
                    : form.timeClasses.filter((x) => x !== tc),
                })
              }
            />
            {label}
          </label>
        ))}
      </fieldset>
      <div className="row">
        <button className="button" disabled={save.isPending}>
          Save
        </button>
        {save.isSuccess && <span className="muted">Saved.</span>}
        {save.isError && <span className="error">{save.error.message}</span>}
      </div>
    </form>
  );
}
