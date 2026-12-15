import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { api } from '../../lib/api';

const games = (n: number) => `${n} new game${n === 1 ? '' : 's'}`;

/**
 * After loading games: "Analyse them", one confirmation, then exactly those games are
 * queued. Only offered for games in the counted time classes (the server picks them).
 */
export function AnalyseNew({ ids }: { ids: string[] }) {
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const analyse = useMutation({
    mutationFn: async () => {
      for (const id of ids) await api.analyse(id);
    },
    onSuccess: () => {
      setConfirm(false);
      void qc.invalidateQueries({ queryKey: ['games'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
  if (ids.length === 0) return null;
  if (analyse.isSuccess) return <span className="muted"> Analysing the {games(ids.length)}.</span>;
  const title = `Analyse the ${games(ids.length)}?`;
  return (
    <>
      {' '}
      <button className="button small" onClick={() => setConfirm(true)}>
        Analyse {ids.length === 1 ? 'it' : 'them'}
      </button>
      {confirm && (
        <ConfirmDialog
          title={title}
          confirmLabel={analyse.isPending ? 'Starting…' : 'Analyse'}
          busy={analyse.isPending}
          onConfirm={() => analyse.mutate()}
          onCancel={() => setConfirm(false)}
        >
          <p className="muted">
            Stockfish runs on this computer, one game after another, a few minutes each. Best not to
            start it while you're playing a live game.
          </p>
          {analyse.isError && <p className="error">{analyse.error.message}</p>}
        </ConfirmDialog>
      )}
    </>
  );
}
