import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { PLAN_KEYS, type PlanKey, type PlanResponse } from '@chesslab/api-contracts';
import { api } from '../../lib/api';
import { categoryLabel } from '../../lib/labels';

export const PLAN_LABELS: Record<PlanKey, { label: string; unit: string; to?: string }> = {
  games: { label: 'Rapid games played', unit: 'games', to: '/games' },
  selfReviews: { label: 'Games reviewed yourself', unit: 'reviews' },
  exercises: { label: 'Exercises from your games', unit: 'exercises', to: '/training' },
  puzzles: { label: 'Puzzles in ChessLab', unit: 'puzzles', to: '/puzzles' },
  cctv: { label: 'CCTV positions', unit: 'positions', to: '/cctv' },
  endgames: { label: 'Positions played out', unit: 'play-outs', to: '/playout' },
  readingMinutes: { label: 'Reading', unit: 'minutes' },
  phonePuzzleDays: { label: 'Bus puzzle days', unit: 'days' },
};

export const planCompletion = (p: Pick<PlanResponse, 'targets' | 'done'>) => {
  const keys = PLAN_KEYS.filter((k) => (p.targets[k] ?? 0) > 0);
  return keys.length
    ? keys.reduce((s, k) => s + Math.min(1, (p.done[k] ?? 0) / p.targets[k]!), 0) / keys.length
    : 0;
};

const today = () => new Date().toISOString().slice(0, 10);

export function PlanPage() {
  const plan = useQuery({ queryKey: ['plan'], queryFn: api.plan });
  if (plan.isPending) return <p className="muted">Loading…</p>;
  if (plan.isError) return <p className="error">{plan.error.message}</p>;
  const p = plan.data;
  return (
    <section>
      <div className="page-head">
        <h1>Your plan</h1>
        <span className="muted session-line">
          Week of{' '}
          {new Date(p.weekStart).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })} ·{' '}
          {Math.round(planCompletion(p) * 100)}% done
          {p.streakWeeks > 0 &&
            ` · ${p.streakWeeks} good week${p.streakWeeks === 1 ? '' : 's'} in a row`}
        </span>
      </div>
      <div className="plan-grid">
        <Routine p={p} />
        <div>
          <WeekCard p={p} />
          <LogCard p={p} />
        </div>
      </div>
    </section>
  );
}

function Routine({ p }: { p: PlanResponse }) {
  const review = p.toReview[0];
  return (
    <div className="card routine">
      <h2>The routine</h2>
      <h3>Every evening (about an hour)</h3>
      <ol>
        <li>
          <strong>Warm up, 10 minutes.</strong>{' '}
          <Link to="/training">Exercises from your games</Link> first, then{' '}
          <Link to="/puzzles">puzzles on your weaknesses</Link>.
        </li>
        <li>
          <strong>Play one rapid game</strong> (15+10 on Lichess). On every move, run CCTV: Checks,
          Captures, Threats, then Vulnerabilities of the move you want to play.
        </li>
        <li>
          <strong>Review it straight away.</strong> Import it, mark the critical moments yourself,
          then compare with the engine and the CCTV scorecard.
          {review && (
            <>
              {' '}
              Next up: <Link to={`/games/${review.gameId}`}>{review.gameName}</Link>.
            </>
          )}
        </li>
        <li>
          <strong>Only then a second game.</strong> After a loss, never play again without reviewing
          first: no revenge games.
        </li>
      </ol>
      <h3>On the bus</h3>
      <p>
        15 minutes of Lichess puzzles on your phone, on the themes from your games
        {p.phoneThemes.length > 0 ? ':' : '.'}
      </p>
      {p.phoneThemes.length > 0 && (
        <div className="chips">
          {p.phoneThemes.map((t) => (
            <a key={t.theme} className="chip" href={t.url} target="_blank" rel="noreferrer">
              {t.label} ↗
            </a>
          ))}
        </div>
      )}
      <p className="muted small">
        Solve slowly enough to be sure before you move: accuracy first, speed comes with it.
        {p.focus.length > 0 && (
          <> Your recent weaknesses: {p.focus.map(categoryLabel).join(', ')}.</>
        )}
      </p>
      <h3>Two or three times a week</h3>
      <ul>
        <li>
          One <Link to="/playout">endgame drill or play-out</Link> from your own games.
        </li>
        <li>
          20 minutes of your <Link to="/puzzles">Woodpecker set</Link>.
        </li>
      </ul>
      <h3>Reading</h3>
      <p>
        With <em>Logical Chess: Move by Move</em>: before you read each game, play it in{' '}
        <Link to="/study">Guess the move</Link> from the winner's side. Then read Chernev's
        explanations for the moves you guessed wrong.
      </p>
      <h3>Sunday</h3>
      <p>
        Look at <Link to="/progress">Progress</Link>: is the CCTV miss rate falling, and does the
        rating line follow the work?
      </p>
    </div>
  );
}

function WeekCard({ p }: { p: PlanResponse }) {
  const [editing, setEditing] = useState(false);
  return (
    <div className="card">
      <div className="card-head">
        <h2>This week</h2>
        <button className="link" onClick={() => setEditing((e) => !e)}>
          {editing ? 'Done' : 'Change targets'}
        </button>
      </div>
      {editing ? (
        <TargetsForm p={p} />
      ) : (
        <ul className="plain week">
          {PLAN_KEYS.filter((k) => (p.targets[k] ?? 0) > 0).map((k) => {
            const done = p.done[k] ?? 0;
            const target = p.targets[k]!;
            const l = PLAN_LABELS[k];
            return (
              <li key={k}>
                <div className="week-row">
                  <span>{l.to ? <Link to={l.to}>{l.label}</Link> : l.label}</span>
                  <span className={done >= target ? 'good' : 'muted'}>
                    {done} / {target} {l.unit}
                  </span>
                </div>
                <div className="bar-track">
                  <div
                    className="bar-fill"
                    style={{ width: `${Math.min(100, (done / target) * 100)}%` }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function TargetsForm({ p }: { p: PlanResponse }) {
  const qc = useQueryClient();
  const [t, setT] = useState(p.targets);
  const save = useMutation({
    mutationFn: () => api.savePlanTargets(t),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['plan'] }),
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      {PLAN_KEYS.map((k) => (
        <label key={k} className="target-row">
          <span>{PLAN_LABELS[k].label}</span>
          <input
            type="number"
            min={0}
            max={1000}
            value={t[k] ?? 0}
            onChange={(e) => setT({ ...t, [k]: Number(e.target.value) })}
          />
          <span className="muted small">{PLAN_LABELS[k].unit} a week</span>
        </label>
      ))}
      <button className="button" disabled={save.isPending}>
        Save targets
      </button>
      {save.isSuccess && <span className="muted small"> Saved.</span>}
    </form>
  );
}

function LogCard({ p }: { p: PlanResponse }) {
  const qc = useQueryClient();
  const [minutes, setMinutes] = useState(30);
  const [note, setNote] = useState('');
  const refresh = () => void qc.invalidateQueries({ queryKey: ['plan'] });
  const log = useMutation({ mutationFn: api.logActivity, onSuccess: refresh });
  const del = useMutation({ mutationFn: api.deleteActivity, onSuccess: refresh });
  const busToday = p.log.some((a) => a.kind === 'phone_puzzles' && a.day === today());
  return (
    <div className="card">
      <h2>Log training away from ChessLab</h2>
      <div className="row">
        <button
          className="button secondary"
          disabled={busToday || log.isPending}
          onClick={() => log.mutate({ kind: 'phone_puzzles', minutes: 15 })}
        >
          {busToday ? 'Bus puzzles logged today ✓' : 'I did my bus puzzles today'}
        </button>
      </div>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          log.mutate({ kind: 'reading', minutes, note: note.trim() || undefined });
          setNote('');
        }}
      >
        <label>
          Read for{' '}
          <input
            type="number"
            min={1}
            max={600}
            value={minutes}
            onChange={(e) => setMinutes(Number(e.target.value))}
            style={{ width: '4.5rem' }}
          />{' '}
          min
        </label>
        <input
          placeholder="What (e.g. Logical Chess, game 4)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <button className="button secondary" disabled={log.isPending}>
          Log reading
        </button>
      </form>
      {p.log.length > 0 && (
        <ul className="plain small">
          {p.log.map((a) => (
            <li key={a.id}>
              {a.day} · {a.kind === 'reading' ? `read ${a.minutes} min` : 'bus puzzles'}
              {a.note && ` · ${a.note}`}{' '}
              <button className="link" onClick={() => del.mutate(a.id)} aria-label="Remove entry">
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      {log.isError && <p className="error">{log.error.message}</p>}
    </div>
  );
}
