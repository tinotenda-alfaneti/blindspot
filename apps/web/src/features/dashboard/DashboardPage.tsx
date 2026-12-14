import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AnalyticsOverview } from '@chesslab/api-contracts';
import { Link } from 'react-router';
import { api } from '../../lib/api';
import { nameOf, outcomeFor } from '../../lib/format';
import { insightText } from '../../lib/insight';
import { categoryLabel } from '../../lib/labels';
import { SystemStatus } from './SystemStatus';
import { PLAN_KEYS, type PlanResponse } from '@chesslab/api-contracts';
import { PLAN_LABELS, planCompletion } from '../plan/PlanPage';
import { Icon, type IconName } from '../../components/Icon';

const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)}%`);

export function DashboardPage() {
  const overview = useQuery({ queryKey: ['dashboard', 'overview'], queryFn: api.overview });
  const games = useQuery({ queryKey: ['games', 'recent'], queryFn: () => api.games(5) });
  const plan = useQuery({ queryKey: ['plan'], queryFn: api.plan });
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
                <p>{insightText(o.insight)}</p>
              ) : (
                <p className="muted">
                  {o.games.analysed < 3
                    ? 'Analyse at least 3 games and ChessLab will point out your most common problem.'
                    : `No single problem stands out in your recent games. ${o.training.due > 0 ? 'Work through your due exercises.' : 'No exercises are due right now.'}`}{' '}
                  <Link to="/games">Go to games</Link>
                </p>
              )}
            </div>
            <Link className="button big" to="/training">
              <Icon name="bolt" /> {o.training.due > 0 ? `Train · ${o.training.due} due` : 'Train'}
            </Link>
          </div>

          {o.lastGame && <LastGameCard g={o.lastGame} />}
          {plan.data && <WeekCard p={plan.data} />}

          <div className="grid">
            <Tile icon="clock" label="Exercises due" value={o.training.due} to="/training" />
            <Tile
              icon="games"
              label="Games analysed"
              value={`${o.games.analysed} / ${o.games.total}`}
              to="/games"
            />
            <Tile icon="cctv" label="Analyses running" value={o.games.pendingAnalyses} />
            <Tile
              icon="target"
              label="Exercise accuracy"
              value={pct(o.training.accuracy)}
              to="/progress"
            />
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
                      {categoryLabel(m.category)} · {m.gameName}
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
                    <Link to={`/games/${g.id}`}>{nameOf(g)}</Link>{' '}
                    <span className={`outcome outcome-${outcomeFor(g)}`}>{outcomeFor(g)}</span>{' '}
                    <span className="muted">{g.analysisStatus ?? 'not analysed'}</span>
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

const STEPS = [
  ['checks', 'C', 'Checks'],
  ['captures', 'C', 'Captures'],
  ['threats', 'T', 'Threats'],
  ['vulnerabilities', 'V', 'Vulnerabilities'],
] as const;

/** Play one, review one: the newest game and what the CCTV routine missed in it. */
function LastGameCard({ g }: { g: NonNullable<AnalyticsOverview['lastGame']> }) {
  const qc = useQueryClient();
  const analyse = useMutation({
    mutationFn: () => api.analyse(g.gameId),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['dashboard'] }),
  });
  const misses = STEPS.reduce((n, [k]) => n + (g.letters[k] ?? 0), 0);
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
            {misses === 0
              ? 'No CCTV misses: every check, capture and threat was covered and nothing was left open.'
              : `${misses} mistake${misses === 1 ? '' : 's'} the CCTV routine would have caught.`}
          </p>
          <div className="chips">
            {STEPS.map(([k, letter, title]) => (
              <span key={k} className={`chip${g.letters[k] ? ' miss' : ''}`}>
                <span className="letter">{letter}</span> {title}: {g.letters[k] ?? 0}
              </span>
            ))}
          </div>
          <Link className="button" to={`/games/${g.gameId}`}>
            Review it
          </Link>
        </>
      ) : (
        <>
          <p className="muted">Not analysed yet. Analyse it, then go through the scorecard.</p>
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

/** How much of this week's plan is done, and the items still open. */
function WeekCard({ p }: { p: PlanResponse }) {
  const open = PLAN_KEYS.filter((k) => (p.targets[k] ?? 0) > (p.done[k] ?? 0)).slice(0, 4);
  return (
    <div className="card">
      <div className="card-head">
        <h2>This week</h2>
        <Link to="/plan">{Math.round(planCompletion(p) * 100)}% of your plan · open it</Link>
      </div>
      {open.length === 0 ? (
        <p>Everything on this week's plan is done.</p>
      ) : (
        <p className="muted">
          Still to do:{' '}
          {open
            .map((k) => `${p.targets[k]! - (p.done[k] ?? 0)} ${PLAN_LABELS[k].unit}`)
            .join(' · ')}
        </p>
      )}
    </div>
  );
}
