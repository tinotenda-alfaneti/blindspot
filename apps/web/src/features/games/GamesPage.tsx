import { useQuery } from '@tanstack/react-query';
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
  const { data, isPending, isError, error } = useQuery({
    queryKey: ['games'],
    queryFn: () => api.games(),
  });

  return (
    <section>
      <h1>Games</h1>
      <SyncPanel />
      <ImportPanel />
      <div className="card">
        <h2>Your games {data && <span className="muted">({data.total})</span>}</h2>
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
