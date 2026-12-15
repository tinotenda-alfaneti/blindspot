import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AnalyticsOverview } from '@blindspot/api-contracts';
import { Link } from 'react-router';
import { api } from '../../lib/api';
import { nameOf, outcomeFor } from '../../lib/format';
import { insightText } from '../../lib/insight';
import { SystemStatus } from './SystemStatus';
import { LichessPractice } from '../training/LichessPractice';
import { Icon, type IconName } from '../../components/Icon';

const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)}%`);

export function DashboardPage() {
  const overview = useQuery({ queryKey: ['dashboard', 'overview'], queryFn: api.overview });
  const games = useQuery({ queryKey: ['games', 'recent'], queryFn: () => api.games(20) });
  // Games from the last 24 hours only (played time, or import time if unknown).
  const [since] = useState(() => Date.now() - 24 * 3600_000);
  const today = games.data?.games.filter(
    (g) => new Date(g.playedAt ?? g.importedAt).getTime() >= since,
  );
  const o = overview.data;

  return (
    <section>
      <div className="page-head">
        <h1>Welcome back</h1>
        <SystemStatus />
      </div>
      {overview.isError && <p className="error">{overview.error.message}</p>}
      {o && (
        <>
          <div className="card hero">
            <div>
              <h2>What to work on</h2>
              {o.insight ? (
                <>
                  <p>{insightText(o.insight)}</p>
                  {o.insight.pattern && <PatternLine p={o.insight.pattern} />}
                </>
              ) : (
                <p className="muted">
                  {o.games.analysed < 3
                    ? 'Analyse at least 3 games and Blindspot will point out your most common problem.'
                    : `No single problem stands out in your recent games. ${o.training.due > 0 ? 'Work through your due exercises.' : 'No exercises are due right now.'}`}{' '}
                  <Link to="/games">Go to games</Link>
                </p>
              )}
            </div>
            {/* Only when there is something to train: no empty button. */}
            {o.training.due > 0 && (
              <Link className="button big" to="/training">
                <Icon name="bolt" /> Train · {o.training.due} due
              </Link>
            )}
          </div>

          {o.lastGame && <LastGameCard g={o.lastGame} />}
          <LichessPractice />

          <div className="grid">
            <Tile icon="clock" label="Exercises due" value={o.training.due} to="/training" />
            <Tile
              icon="target"
              label="Exercise accuracy"
              value={pct(o.training.accuracy)}
              to="/progress"
            />
          </div>

          {today && today.length > 0 && (
            <div className="card">
              <h2>Today's games</h2>
              <ul className="plain">
                {today.map((g) => (
                  <li key={g.id}>
                    <Link to={`/games/${g.id}`}>{nameOf(g)}</Link>{' '}
                    <span className={`outcome outcome-${outcomeFor(g)}`}>{outcomeFor(g)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}

type Pattern = NonNullable<NonNullable<AnalyticsOverview['insight']>['pattern']>;

/** The specific pattern behind the insight: which piece and how, a recent example, a habit. */
function PatternLine({ p }: { p: Pattern }) {
  return (
    <>
      <p className="pattern">
        {p.count > 1 ? (
          <>
            Most often you <strong>{p.text}</strong> ({p.count} times). Last time:{' '}
          </>
        ) : (
          <>
            Most recently you <strong>{p.text}</strong>:{' '}
          </>
        )}
        <Link to={`/games/${p.example.gameId}`}>
          {p.example.move} in {p.example.gameName}
        </Link>
        .
      </p>
      <p className="tip">
        <Icon name="target" size={15} /> {p.tip}
      </p>
    </>
  );
}

function Tile({
  icon,
  label,
  value,
  to,
}: {
  icon: IconName;
  label: string;
  value: number | string;
  to?: string;
}) {
  const body = (
    <>
      <div className="tile-label">
        <Icon name={icon} size={16} /> {label}
      </div>
      <div className="stat">{value}</div>
    </>
  );
  return to ? (
    <Link className="card tile" to={to}>
      {body}
    </Link>
  ) : (
    <div className="card tile">{body}</div>
  );
}

/** Play one, review one: the newest game, how many mistakes it had, and a way in. */
function LastGameCard({ g }: { g: NonNullable<AnalyticsOverview['lastGame']> }) {
  const qc = useQueryClient();
  const analyse = useMutation({
    mutationFn: () => api.analyse(g.gameId),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['dashboard'] }),
  });
  const mistakes = g.mistakes;
  return (
    <div className="card last-game">
      <div className="card-head">
        <h2>Your last game</h2>
        <span className="muted">
          {g.gameName} · {g.result === 'unknown' ? 'result unknown' : g.result}
        </span>
      </div>
      {g.analysed ? (
        <>
          <p>
            {mistakes === 0
              ? 'No mistakes or blunders. Still worth a quick look at the moments that felt hard.'
              : `${mistakes} mistake${mistakes === 1 ? '' : 's'} or blunder${mistakes === 1 ? '' : 's'}. Find them yourself first, then compare with the engine.`}
          </p>
          <Link className="button" to={`/games/${g.gameId}`}>
            Review it
          </Link>
        </>
      ) : (
        <>
          <p className="muted">Not analysed yet. Analyse it, then review it.</p>
          {analyse.isSuccess ? (
            <p>
              Analysis queued. <Link to={`/games/${g.gameId}`}>Watch it run</Link>
            </p>
          ) : (
            <button
              className="button"
              onClick={() => analyse.mutate()}
              disabled={analyse.isPending}
            >
              Analyse it
            </button>
          )}
          {analyse.isError && <p className="error">{analyse.error.message}</p>}
        </>
      )}
    </div>
  );
}
