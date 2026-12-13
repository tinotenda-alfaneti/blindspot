import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { api } from '../../lib/api';
import { formatDate, opponentOf, outcomeFor } from '../../lib/format';
import { insightText } from '../../lib/insight';
import { categoryLabel } from '../../lib/labels';
import { SystemStatus } from './SystemStatus';

const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)}%`);

export function DashboardPage() {
  const overview = useQuery({ queryKey: ['dashboard', 'overview'], queryFn: api.overview });
  const games = useQuery({ queryKey: ['games', 'recent'], queryFn: () => api.games(5) });
  const o = overview.data;

  return (
    <section>
      <h1>Dashboard</h1>
      <SystemStatus />
      {overview.isError && <p className="error">{overview.error.message}</p>}
      {o && (
        <>
          <div className="card">
            <h2>What to work on</h2>
            {o.insight ? (
              <>
                <p>{insightText(o.insight)}</p>
                <Link className="button" to="/training">
                  Start training
                </Link>
              </>
            ) : (
              <p className="muted">
                {o.games.analysed < 3
                  ? 'Analyse at least 3 games and ChessLab will point out your most common problem.'
                  : `No single problem stands out in your recent games. ${o.training.due > 0 ? 'Work through your due exercises.' : 'No exercises are due right now.'}`}{' '}
                <Link to="/games">Go to games</Link>
              </p>
            )}
          </div>

          <div className="grid">
            <Tile label="Exercises due" value={o.training.due} to="/training" />
            <Tile
              label="Games analysed"
              value={`${o.games.analysed} / ${o.games.total}`}
              to="/games"
            />
            <Tile label="Analyses running" value={o.games.pendingAnalyses} />
            <Tile label="Exercise accuracy" value={pct(o.training.accuracy)} to="/progress" />
          </div>

          <div className="grid">
            <div className="card">
              <h2>Recent mistakes</h2>
              {o.recentMistakes.length === 0 && <p className="muted">None yet.</p>}
              <ul className="plain">
                {o.recentMistakes.map((m) => (
                  <li key={`${m.gameId}-${m.ply}`}>
                    <Link to={`/games/${m.gameId}?ply=${m.ply}`}>
                      {Math.ceil(m.ply / 2)}. {m.playedSan}
                    </Link>{' '}
                    <span className={`sev-badge sev-${m.severity}`}>{m.severity}</span>{' '}
                    <span className="muted">
                      {categoryLabel(m.category)} · vs {m.opponent}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="card">
              <h2>Recent games</h2>
              {games.data?.games.length === 0 && (
                <p className="muted">Import a game to get started.</p>
              )}
              <ul className="plain">
                {games.data?.games.map((g) => (
                  <li key={g.id}>
                    <Link to={`/games/${g.id}`}>{opponentOf(g)}</Link>{' '}
                    <span className={`outcome outcome-${outcomeFor(g)}`}>{outcomeFor(g)}</span>{' '}
                    <span className="muted">
                      {formatDate(g.playedAt)} · {g.analysisStatus ?? 'not analysed'}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </>
      )}
    </section>
  );
}

function Tile({ label, value, to }: { label: string; value: number | string; to?: string }) {
  const body = (
    <>
      <div className="muted">{label}</div>
      <div className="stat">{value}</div>
    </>
  );
  return (
    <div className="card">
      {to ? (
        <Link to={to} style={{ color: 'inherit', textDecoration: 'none' }}>
          {body}
        </Link>
      ) : (
        body
      )}
    </div>
  );
}
