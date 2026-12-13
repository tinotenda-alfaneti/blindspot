import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import type { AnalyticsOverview, TrendBucket } from '@chesslab/api-contracts';
import { BarList, TrendChart } from '../../components/charts/TrendChart';
import { api } from '../../lib/api';
import { trendTakeaway } from '../../lib/insight';
import { categoryLabel } from '../../lib/labels';

type TrendKey = 'blunders' | 'missedTactics' | 'missedThreats' | 'hangingPieces';
const TRENDS: { key: TrendKey; title: string }[] = [
  { key: 'blunders', title: 'Blunders per game' },
  { key: 'missedThreats', title: 'Missed threats per game' },
  { key: 'missedTactics', title: 'Missed tactics per game' },
  { key: 'hangingPieces', title: 'Hanging pieces per game' },
];
const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)}%`);
const num = (v: number | null, dp = 1) => (v === null ? '—' : v.toFixed(dp));
const shortDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '?';

export function ProgressPage() {
  const { data, isPending, isError, error } = useQuery({
    queryKey: ['dashboard', 'overview'],
    queryFn: api.overview,
  });
  if (isPending) return <p className="muted">Loading…</p>;
  if (isError) return <p className="error">{error.message}</p>;
  return <Progress o={data} />;
}

function Progress({ o }: { o: AnalyticsOverview }) {
  const label = (t: TrendBucket) => `${shortDate(t.from)}–${shortDate(t.to)}`;
  return (
    <section>
      <h1>Progress</h1>
      <p className="muted">
        Based on {o.games.analysed} analysed game{o.games.analysed === 1 ? '' : 's'}, grouped in
        tens (oldest first).
      </p>

      <div className="grid">
        {TRENDS.map(({ key, title }) => (
          <div className="card" key={key}>
            <h2>{title}</h2>
            <p className="takeaway">{trendTakeaway(o.trends, key)}</p>
            {o.trends.length >= 2 ? (
              <TrendChart
                ariaLabel={title}
                points={o.trends.map((t) => ({ label: label(t), value: t[key] }))}
                format={(v) => v.toFixed(1)}
              />
            ) : o.trends.length === 1 ? (
              <p>
                <span className="stat">{num(o.trends[0]![key])}</span>{' '}
                <span className="muted">so far</span>
              </p>
            ) : (
              <p className="muted">No analysed games yet.</p>
            )}
          </div>
        ))}
      </div>

      <div className="grid">
        <div className="card">
          <h2>Recurring mistakes</h2>
          <p className="takeaway muted">
            Per game, before vs after you started training each kind of mistake.
          </p>
          {o.recurring.length === 0 ? (
            <p className="muted">Train some exercises to start measuring this.</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Mistake</th>
                  <th>Before</th>
                  <th>After</th>
                  <th>Games</th>
                </tr>
              </thead>
              <tbody>
                {o.recurring.map((r) => (
                  <tr key={r.category}>
                    <td>{categoryLabel(r.category)}</td>
                    <td>{num(r.before, 2)}</td>
                    <td>{num(r.after, 2)}</td>
                    <td className="muted">
                      {r.gamesBefore} / {r.gamesAfter}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className="card">
          <h2>Mistakes by type</h2>
          {o.mistakesByCategory.length === 0 ? (
            <p className="muted">None yet.</p>
          ) : (
            <BarList
              rows={o.mistakesByCategory.map((c) => ({
                label: categoryLabel(c.category),
                value: c.count,
              }))}
              format={(v) => String(v)}
            />
          )}
        </div>
      </div>

      <div className="grid">
        <div className="card">
          <h2>Exercise accuracy</h2>
          {o.exerciseAccuracy.length === 0 ? (
            <p className="muted">No exercises attempted yet.</p>
          ) : (
            <BarList
              max={1}
              rows={o.exerciseAccuracy.map((c) => ({
                label: categoryLabel(c.category),
                value: c.accuracy,
              }))}
              format={(v) => pct(v)}
            />
          )}
          <p className="takeaway">
            New positions: <strong>{pct(o.familiarity.firstTry.accuracy)}</strong> (
            {o.familiarity.firstTry.attempts}) · Reviews:{' '}
            <strong>{pct(o.familiarity.review.accuracy)}</strong> ({o.familiarity.review.attempts})
          </p>
          <p className="muted takeaway">
            Accuracy on new positions shows real pattern recognition; reviews can also reflect
            memory.
          </p>
        </div>
        <CctvCard cctv={o.cctv} />
        <div className="card">
          <h2>When mistakes happen</h2>
          <BarList
            rows={o.phases.map((p) => ({ label: p.phase, value: p.mistakes }))}
            format={(v) => String(v)}
          />
          <p className="takeaway">
            {o.endgame.games === 0
              ? 'No analysed game has reached an endgame yet.'
              : `Endgames reached: ${o.endgame.games} · you scored ${pct(o.endgame.score)} · ${num(o.endgame.mistakesPerGame)} mistakes per endgame.`}
          </p>
          <p className="takeaway">
            {o.timePressure.lowClockMoves === 0
              ? 'No moves played with under 10% of your clock left yet.'
              : `With under 10% of your clock left: ${num(o.timePressure.lowClockRate)} mistakes per 100 moves (${o.timePressure.lowClockMoves} moves), vs ${num(o.timePressure.normalRate)} otherwise.`}
          </p>
        </div>
      </div>

      <div className="grid">
        <div className="card">
          <h2>Openings</h2>
          <table className="table">
            <thead>
              <tr>
                <th>Opening</th>
                <th>Games</th>
                <th>Score</th>
                <th>Mistakes in first 15 moves</th>
              </tr>
            </thead>
            <tbody>
              {o.openings.map((op) => (
                <tr key={op.name}>
                  <td>{op.name}</td>
                  <td>{op.games}</td>
                  <td>{pct(op.score)}</td>
                  <td>{num(op.earlyMistakes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card">
          <h2>Training consistency</h2>
          <p className="takeaway">
            Streak: <strong>{o.consistency.streak}</strong> day
            {o.consistency.streak === 1 ? '' : 's'} · {o.training.due} exercises due
          </p>
          <div className="days" role="img" aria-label="Exercises attempted per day, last 14 days">
            {o.consistency.days.map((d) => {
              const max = Math.max(1, ...o.consistency.days.map((x) => x.attempts));
              return (
                <div
                  key={d.date}
                  className="day"
                  title={`${shortDate(d.date)}: ${d.attempts} attempt${d.attempts === 1 ? '' : 's'}`}
                >
                  <span
                    style={{ height: `${d.attempts ? Math.max(8, (d.attempts / max) * 100) : 0}%` }}
                  />
                </div>
              );
            })}
          </div>
          <div className="legend">
            <span>{shortDate(o.consistency.days[0]?.date ?? null)}</span>
            <span style={{ marginLeft: 'auto' }}>today</span>
          </div>
        </div>
      </div>
    </section>
  );
}

const CCTV_LABELS: Record<AnalyticsOverview['cctv']['steps'][number]['step'], string> = {
  observed: 'Saw what changed',
  threatIdentified: 'Spotted the threat',
  hangingRecognised: 'Saw hanging pieces',
  candidatesRelevant: 'Considered a good move',
  replyAnticipated: 'Anticipated the reply',
  decisionReasonable: 'Chose a sound move',
};

/** Which step of the thinking routine breaks down: threat recognition vs calculation vs decision. */
function CctvCard({ cctv }: { cctv: AnalyticsOverview['cctv'] }) {
  const graded = cctv.steps.filter((s) => s.rate !== null && s.n >= 3);
  const weakest = [...graded].sort((a, b) => a.rate! - b.rate!)[0];
  return (
    <div className="card">
      <h2>Chess CCTV</h2>
      {cctv.attempts === 0 ? (
        <p className="muted">
          No CCTV positions done yet. <Link to="/cctv">Try one</Link>.
        </p>
      ) : (
        <>
          <BarList
            max={1}
            rows={cctv.steps
              .filter((s) => s.rate !== null)
              .map((s) => ({ label: CCTV_LABELS[s.step], value: s.rate! }))}
            format={(v) => pct(v)}
          />
          <p className="takeaway">
            {weakest
              ? `Weakest step over your last ${Math.min(cctv.attempts, cctv.window)} positions: ${CCTV_LABELS[weakest.step].toLowerCase()} (${pct(weakest.rate)}).`
              : 'Do a few more positions to see which step needs work.'}
          </p>
        </>
      )}
    </div>
  );
}
