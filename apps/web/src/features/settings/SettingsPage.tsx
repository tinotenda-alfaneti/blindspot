import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Settings } from '@chesslab/api-contracts';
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
    onSuccess: (s) => qc.setQueryData(['settings'], s),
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
