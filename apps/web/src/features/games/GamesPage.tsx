import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { timeClass } from '@chesslab/chess-domain';
import { Link } from 'react-router';
import { api } from '../../lib/api';
import { formatDate, opponentOf, outcomeFor } from '../../lib/format';
import { ImportPanel } from './ImportPanel';
import { SyncPanel } from './SyncPanel';

const statusLabel: Record<string, string> = {
  queued: 'Queued',
  running: 'Analysing…',
  done: 'Analysed',
  failed: 'Failed',
};

export function GamesPage() {
  const qc = useQueryClient();
  const { data, isPending, isError, error } = useQuery({
    queryKey: ['games'],
    queryFn: () => api.games(),
    // Keep statuses fresh while analyses are running.
    refetchInterval: (q) =>
      q.state.data?.games.some(
        (g) => g.analysisStatus === 'queued' || g.analysisStatus === 'running',
      )
        ? 5000
        : false,
  });
  const analyseAll = useMutation({
    mutationFn: api.analyseAll,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['games'] }),
  });

  return (
    <section>
      <h1>Games</h1>
      <SyncPanel />
      <ImportPanel />
      <div className="card">
        <div className="card-head">
          <h2>Your games {data && <span className="muted">({data.total})</span>}</h2>
          <button
            className="button secondary"
            disabled={analyseAll.isPending}
            onClick={() => analyseAll.mutate()}
            title="Runs Stockfish on this computer for every stored game in the time classes chosen in Settings"
          >
            Analyse all
          </button>
        </div>
        {analyseAll.data && (
          <p className="muted">
            {analyseAll.data.queued > 0
              ? `Queued ${analyseAll.data.queued} game${analyseAll.data.queued === 1 ? '' : 's'} for analysis.`
              : 'Every game in your chosen time classes is already analysed or queued.'}
          </p>
        )}
        {analyseAll.isError && <p className="error">{analyseAll.error.message}</p>}
        {isPending && <p className="muted">Loading…</p>}
        {isError && <p className="error">{error.message}</p>}
        {data && data.games.length === 0 && (
          <p className="muted">No games yet. Import some above.</p>
        )}
        {data && data.games.length > 0 && (
          <table className="table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Opponent</th>
                <th>Time</th>
                <th>Colour</th>
                <th>Result</th>
                <th>Opening</th>
                <th>Moves</th>
                <th>Analysis</th>
              </tr>
            </thead>
            <tbody>
              {data.games.map((g) => {
                const outcome = outcomeFor(g);
                return (
                  <tr key={g.id}>
                    <td>{formatDate(g.playedAt)}</td>
                    <td>
                      <Link to={`/games/${g.id}`}>{opponentOf(g)}</Link>
                    </td>
                    <td className="muted">{timeClass(g.timeControl) ?? '—'}</td>
                    <td>{g.playerColor ?? '—'}</td>
                    <td>
                      <span className={`outcome outcome-${outcome}`}>
                        {outcome === 'unknown' ? g.result : outcome}
                      </span>
                    </td>
                    <td>{g.opening ?? g.eco ?? '—'}</td>
                    <td>{Math.ceil(g.plies / 2)}</td>
                    <td>{g.analysisStatus ? statusLabel[g.analysisStatus] : 'Not analysed'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
