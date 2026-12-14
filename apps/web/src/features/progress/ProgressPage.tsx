import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import type { AnalyticsOverview } from '@chesslab/api-contracts';
import { BarList } from '../../components/charts/TrendChart';
import { RatingLine, WeekBars } from '../../components/charts/RatingChart';
import { CountUp, Sparkline } from '../../components/motion';
import { api } from '../../lib/api';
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

type Tab = 'mistakes' | 'cctv' | 'pieces' | 'time' | 'rating' | 'training' | 'games';
const TABS: [Tab, string][] = [
  ['mistakes', 'Mistakes'],
  ['cctv', 'CCTV'],
  ['pieces', 'Pieces'],
  ['time', 'Clock'],
  ['rating', 'Rating'],
  ['training', 'Training'],
  ['games', 'Games'],
];

function Progress({ o }: { o: AnalyticsOverview }) {
  const [tab, setTab] = useState<Tab>('mistakes');
  return (
    <section>
      <div className="page-head">
        <h1>Progress</h1>
        <span className="muted">
          {o.games.analysed} analysed game{o.games.analysed === 1 ? '' : 's'} · grouped in tens
        </span>
      </div>
      <p className="muted scope-note">
        Counting {listOf(o.scope.timeClasses)} games only
        {o.scope.excludedGames > 0 && (
          <>
            {' '}
            · {o.scope.excludedGames} other game{o.scope.excludedGames === 1 ? '' : 's'} left out
          </>
        )}{' '}
        · <Link to="/settings">change</Link>
        {o.games.analysed < o.games.total && (
          <>
            {' '}
            · {o.games.total - o.games.analysed} not analysed yet
            {o.games.pendingAnalyses > 0 && ` (${o.games.pendingAnalyses} in the queue)`}
          </>
        )}
      </p>

      <div className="kpis">
        {TRENDS.map(({ key, title }) => (
          <Kpi key={key} title={title} values={fullBuckets(o).map((t) => t[key])} />
        ))}
      </div>

      <div className="segmented" role="tablist" aria-label="Progress sections">
        {TABS.map(([t, label]) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            className={tab === t ? 'active' : ''}
            onClick={() => setTab(t)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="tab-panel" key={tab} role="tabpanel">
        {tab === 'mistakes' && <MistakesTab o={o} />}
        {tab === 'cctv' && <CctvTab o={o} />}
        {tab === 'pieces' && <PiecesTab o={o} />}
        {tab === 'time' && <TimeTab />}
        {tab === 'rating' && <RatingTab />}
        {tab === 'training' && <TrainingTab o={o} />}
        {tab === 'games' && <GamesTab o={o} />}
      </div>
    </section>
  );
}

/** Lower is better for every tracked rate, so a drop is shown as an improvement. */
function Kpi({ title, values }: { title: string; values: (number | null)[] }) {
  const known = values.filter((v): v is number => v !== null);
  const latest = known.at(-1);
  const first = known[0];
  const delta = known.length >= 2 ? latest! - first! : null;
  const trend =
    delta === null ? null : Math.abs(delta) < 0.05 ? 'flat' : delta < 0 ? 'better' : 'worse';
  return (
    <div className="card kpi">
      <div className="kpi-title">{title}</div>
      <div className="kpi-row">
        <div className="stat">
          {latest === undefined ? '—' : <CountUp value={latest} format={(v) => v.toFixed(1)} />}
        </div>
        <Sparkline values={values} label={title} />
      </div>
      {trend ? (
        <span className={`delta delta-${trend}`}>
          {trend === 'flat'
            ? 'Steady'
            : `${trend === 'better' ? '↓' : '↑'} ${Math.abs(delta!).toFixed(1)} · ${trend}`}
        </span>
      ) : (
        <span className="delta delta-flat">
          {known.length === 1 ? 'First 10 games' : 'No games yet'}
        </span>
      )}
    </div>
  );
}

function MistakesTab({ o }: { o: AnalyticsOverview }) {
  return (
    <>
      <div className="grid two">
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
        <div className="card">
          <h2>When they happen</h2>
          <BarList
            rows={o.phases.map((p) => ({ label: p.phase, value: p.mistakes }))}
            format={(v) => String(v)}
          />
        </div>
      </div>
      <div className="card">
        <h2>Is training working?</h2>
        <p className="takeaway">
          Mistakes per game of each kind, before and after you started training it.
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
                <th>Games (before / after)</th>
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
    </>
  );
}

/** Headline cards compare full groups of 10 only; a short oldest group is too noisy. */
const fullBuckets = (o: AnalyticsOverview) => {
  const full = o.trends.filter((t) => t.games >= 10);
  return full.length > 0 ? full : o.trends;
};

const listOf = (xs: string[]) =>
  xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`;
const GLYPH: Record<string, string> = {
  pawn: '♙',
  knight: '♘',
  bishop: '♗',
  rook: '♖',
  queen: '♕',
  king: '♔',
};
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
/** Below this many moves with a piece, its rate is too noisy to single out. */
const MIN_MOVES = 20;

function PiecesTab({ o }: { o: AnalyticsOverview }) {
  const ps = o.pieces;
  const totalMistakes = ps.reduce((a, p) => a + p.mistakes, 0);
  const totalMissed = ps.reduce((a, p) => a + p.missed, 0);
  const totalMoves = ps.reduce((a, p) => a + p.moves, 0);
  if (totalMistakes === 0 && totalMissed === 0) {
    return (
      <div className="card">
        <p className="muted">Analyse some games to see which pieces your mistakes come from.</p>
      </div>
    );
  }
  const overall = totalMoves > 0 ? (totalMistakes * 100) / totalMoves : null;
  const riskiest = [...ps]
    .filter((p) => p.moves >= MIN_MOVES && p.rate !== null)
    .sort((a, b) => b.rate! - a.rate!)[0];
  const mostMissed = [...ps].sort((a, b) => b.missed - a.missed)[0]!;
  const maxRate = Math.max(...ps.map((p) => p.rate ?? 0), 1e-9);
  const maxMissed = Math.max(...ps.map((p) => p.missed), 1);
  return (
    <>
      <div className="grid three">
        <Figure
          label="Riskiest piece to move"
          value={riskiest?.rate ?? null}
          format={(v) => `${riskiest ? cap(riskiest.piece) : ''} ${v.toFixed(1)}`}
          note={
            riskiest
              ? `mistakes per 100 ${riskiest.piece} moves (average ${num(overall)})`
              : `needs ${MIN_MOVES}+ moves with a piece`
          }
        />
        <Figure
          label="Piece you overlook most"
          value={mostMissed.missed}
          format={(v) => `${cap(mostMissed.piece)} ${v.toFixed(0)}`}
          note={`of ${totalMissed} mistakes, the better move was a ${mostMissed.piece} move`}
        />
        <Figure
          label="Mistakes and blunders counted"
          value={totalMistakes}
          format={(v) => v.toFixed(0)}
          note={`over ${totalMoves} of your moves`}
        />
      </div>
      <div className="card">
        <h2>Piece by piece</h2>
        <p className="takeaway">
          <strong>Moved</strong> is the piece you were moving when it went wrong, per 100 moves with
          that piece, so pieces you move often are not unfairly blamed. <strong>Missed</strong> is
          the piece the better move belonged to: a high number means you tend not to look for that
          piece's moves.
        </p>
        <table className="table pieces-table">
          <thead>
            <tr>
              <th>Piece</th>
              <th className="num">Your moves</th>
              <th>Moved: mistakes per 100 moves</th>
              <th>Missed: better move was this piece</th>
            </tr>
          </thead>
          <tbody>
            {ps.map((p) => (
              <tr key={p.piece}>
                <td>
                  <span className="glyph" aria-hidden="true">
                    {GLYPH[p.piece]}
                  </span>{' '}
                  {cap(p.piece)}
                </td>
                <td className="num">{p.moves}</td>
                <td>
                  <InlineBar
                    value={p.rate ?? 0}
                    max={maxRate}
                    text={
                      p.rate === null
                        ? '—'
                        : `${p.rate.toFixed(1)} · ${p.mistakes} (${p.blunders} blunder${p.blunders === 1 ? '' : 's'})`
                    }
                    faint={p.moves < MIN_MOVES}
                  />
                </td>
                <td>
                  <InlineBar value={p.missed} max={maxMissed} text={`${p.missed}`} tone="missed" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted small">
          Counts only mistakes and blunders in analysed games. Faded rows have fewer than{' '}
          {MIN_MOVES} moves, too few to read much into.
        </p>
      </div>
    </>
  );
}

function InlineBar({
  value,
  max,
  text,
  faint,
  tone,
}: {
  value: number;
  max: number;
  text: string;
  faint?: boolean;
  tone?: 'missed';
}) {
  return (
    <div className={`inline-bar${faint ? ' faint' : ''}${tone ? ` ${tone}` : ''}`}>
      <span className="track">
        <span className="bar" style={{ width: `${Math.max(2, (value / max) * 100)}%` }} />
      </span>
      <span className="num">{text}</span>
    </div>
  );
}

function TrainingTab({ o }: { o: AnalyticsOverview }) {
  const max = Math.max(1, ...o.consistency.days.map((x) => x.attempts));
  return (
    <>
      <div className="grid three">
        <Figure label="Day streak" value={o.consistency.streak} format={(v) => v.toFixed(0)} />
        <Figure
          label="New positions solved"
          value={o.familiarity.firstTry.accuracy}
          format={pctOf}
          note={`${o.familiarity.firstTry.attempts} tries`}
        />
        <Figure
          label="Reviews solved"
          value={o.familiarity.review.accuracy}
          format={pctOf}
          note={`${o.familiarity.review.attempts} tries`}
        />
      </div>
      <div className="grid two">
        <div className="card">
          <h2>Accuracy by mistake type</h2>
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
            New positions show real pattern recognition; reviews can also reflect memory.
          </p>
        </div>
        <div className="card">
          <h2>Last 14 days</h2>
          <div className="days" role="img" aria-label="Exercises attempted per day, last 14 days">
            {o.consistency.days.map((d) => (
              <div
                key={d.date}
                className="day"
                title={`${shortDate(d.date)}: ${d.attempts} attempt${d.attempts === 1 ? '' : 's'}`}
              >
                <span
                  style={{ height: `${d.attempts ? Math.max(8, (d.attempts / max) * 100) : 0}%` }}
                />
              </div>
            ))}
          </div>
          <div className="legend">
            <span>{shortDate(o.consistency.days[0]?.date ?? null)}</span>
            <span style={{ marginLeft: 'auto' }}>today · {o.training.due} due</span>
          </div>
        </div>
      </div>
    </>
  );
}

function GamesTab({ o }: { o: AnalyticsOverview }) {
  return (
    <>
      <div className="grid three">
        <Figure
          label="Endgame score"
          value={o.endgame.games ? o.endgame.score : null}
          format={pctOf}
          note={
            o.endgame.games
              ? `${o.endgame.games} endgame${o.endgame.games === 1 ? '' : 's'} · ${num(o.endgame.mistakesPerGame)} mistakes each`
              : 'No endgames reached yet'
          }
        />
        <Figure
          label="Mistakes / 100 moves, low clock"
          value={o.timePressure.lowClockMoves ? o.timePressure.lowClockRate : null}
          format={(v) => v.toFixed(1)}
          note={
            o.timePressure.lowClockMoves
              ? `${o.timePressure.lowClockMoves} moves under 10% of your clock`
              : 'No moves under 10% of your clock yet'
          }
        />
        <Figure
          label="Mistakes / 100 moves, otherwise"
          value={o.timePressure.normalRate}
          format={(v) => v.toFixed(1)}
        />
      </div>
      <div className="card">
        <h2>Openings</h2>
        {o.openings.length === 0 ? (
          <p className="muted">No analysed games yet.</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Opening</th>
                <th>Games</th>
                <th>Score</th>
                <th>Early mistakes</th>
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
        )}
      </div>
    </>
  );
}

const pctOf = (v: number) => `${Math.round(v * 100)}%`;

function Figure({
  label,
  value,
  format,
  note,
}: {
  label: string;
  value: number | null;
  format: (v: number) => string;
  note?: string;
}) {
  return (
    <div className="card figure">
      <div className="kpi-title">{label}</div>
      <div className="stat">{value === null ? '—' : <CountUp value={value} format={format} />}</div>
      {note && <div className="muted small">{note}</div>}
    </div>
  );
}

const CCTV_LABELS: Record<AnalyticsOverview['cctv']['steps'][number]['step'], string> = {
  checks: 'C · Found every check',
  captures: 'C · Found the captures',
  threats: 'T · Found the threat',
  safeMove: 'V · Played a safe move',
  vulnAware: 'V · Judged own move right',
};
const LETTER: Record<AnalyticsOverview['cctvInGames'][number]['letter'], [string, string]> = {
  checks: ['C', 'Checks'],
  captures: ['C', 'Captures'],
  threats: ['T', 'Threats'],
  vulnerabilities: ['V', 'Vulnerabilities'],
};

/** Is the habit holding in real games, and which step breaks down in the trainer? */
function CctvTab({ o }: { o: AnalyticsOverview }) {
  const cctv = o.cctv;
  const worst = [...o.cctvInGames]
    .filter((c) => c.recent !== null)
    .sort((a, b) => b.recent! - a.recent!)[0];
  const max = Math.max(1e-9, ...o.cctvInGames.flatMap((c) => [c.recent ?? 0, c.previous ?? 0]));
  const graded = cctv.steps.filter((s) => s.rate !== null && s.n >= 3);
  const weakest = [...graded].sort((a, b) => a.rate! - b.rate!)[0];
  return (
    <>
      <div className="card">
        <h2>In your games</h2>
        <p className="takeaway">
          Mistakes and blunders per game, by the CCTV step that would have caught them. Lower is
          better.
          {worst && worst.recent! > 0 && (
            <>
              {' '}
              Lately you skip <strong>{LETTER[worst.letter][1]}</strong> most:{' '}
              {worst.recent!.toFixed(1)} a game.
            </>
          )}
        </p>
        <table className="table pieces-table">
          <thead>
            <tr>
              <th>Step</th>
              <th>Last 10 games</th>
              <th>The 10 before</th>
              <th className="num">All</th>
            </tr>
          </thead>
          <tbody>
            {o.cctvInGames.map((c) => {
              const trend =
                c.recent === null || c.previous === null
                  ? null
                  : c.recent < c.previous
                    ? 'better'
                    : c.recent > c.previous
                      ? 'worse'
                      : 'flat';
              return (
                <tr key={c.letter}>
                  <td className="nowrap">
                    <span className="letter">{LETTER[c.letter][0]}</span> {LETTER[c.letter][1]}
                  </td>
                  <td>
                    <InlineBar
                      value={c.recent ?? 0}
                      max={max}
                      text={`${num(c.recent)} a game${trend && trend !== 'flat' ? (trend === 'better' ? ' · fewer' : ' · more') : ''}`}
                    />
                  </td>
                  <td>
                    <InlineBar
                      value={c.previous ?? 0}
                      max={max}
                      text={num(c.previous)}
                      tone="missed"
                    />
                  </td>
                  <td className="num">{c.total}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="muted small">
          Missed checks, captures and threats are the moves you didn&apos;t find. Vulnerabilities
          are what your move allowed: hanging pieces, tactics, mates and threats you ignored.
          Endgame technique and slow plans aren&apos;t counted here.
        </p>
      </div>
      <div className="card">
        <h2>In the CCTV trainer</h2>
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
              {cctv.avgTimeMs !== null &&
                `Average ${Math.round(cctv.avgTimeMs / 1000)} s a position (target 30 s). `}
              {weakest
                ? `Weakest step over your last ${Math.min(cctv.attempts, cctv.window)} positions: ${CCTV_LABELS[weakest.step].slice(4).toLowerCase()} (${pct(weakest.rate)}).`
                : 'Do a few more positions to see which step needs work.'}
            </p>
          </>
        )}
      </div>
    </>
  );
}

const secs = (ms: number | null) => (ms === null ? '—' : `${Math.round(ms / 1000)} s`);

/** Is time spent where it matters? Critical moments vs the rest, from the PGN clocks. */
function TimeTab() {
  const q = useQuery({ queryKey: ['analytics', 'time'], queryFn: api.timeUse });
  if (q.isPending) return <p className="muted">Loading…</p>;
  if (q.isError) return <p className="error">{q.error.message}</p>;
  const t = q.data;
  if (t.games === 0)
    return (
      <div className="card">
        <p className="muted">No analysed games with clock times yet.</p>
      </div>
    );
  const ratio = t.avgCriticalMs && t.avgOtherMs ? t.avgCriticalMs / t.avgOtherMs : null;
  return (
    <>
      <div className="card">
        <h2>Where your time goes</h2>
        <p className="takeaway">
          Over your last {t.games} analysed games you spent {secs(t.avgCriticalMs)} on critical
          moves and {secs(t.avgOtherMs)} on the rest.{' '}
          {ratio !== null &&
            (ratio < 1.5
              ? 'Strong players slow down a lot more at the critical moments: those are the moves to spend your time on.'
              : 'Good: you slow down when it matters.')}
        </p>
        <div className="grid stat-tiles">
          <div className="card tile">
            <span className="muted small">Critical moves rushed</span>
            <strong>
              {t.rushedCritical} / {t.criticalMoves}
            </strong>
          </div>
          <div className="card tile">
            <span className="muted small">Mistakes played in under 10 s</span>
            <strong>
              {t.fastMistakes} / {t.mistakes}
            </strong>
          </div>
          <div className="card tile">
            <span className="muted small">Long thinks on easy moves</span>
            <strong>{t.slowEasy}</strong>
          </div>
        </div>
        <p className="muted small">
          Critical moments: your mistakes, positions where only one move held, and moves right after
          your opponent slipped. Rushed means under half your usual time per move. Easy moves are
          forced moves and recaptures.
        </p>
      </div>
      <div className="card">
        <h2>Recent games</h2>
        <table className="table">
          <thead>
            <tr>
              <th>Game</th>
              <th className="num">Critical</th>
              <th className="num">Other</th>
              <th className="num">Rushed</th>
              <th className="num">Fast mistakes</th>
            </tr>
          </thead>
          <tbody>
            {t.perGame.map((g) => (
              <tr key={g.gameId}>
                <td>
                  <Link to={`/games/${g.gameId}`}>{g.gameName}</Link>
                </td>
                <td className="num">{secs(g.avgCriticalMs)}</td>
                <td className="num">{secs(g.avgOtherMs)}</td>
                <td className="num">{g.rushedCritical}</td>
                <td className="num">{g.fastMistakes}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** The rating line per site and time class, above training volume per week. */
function RatingTab() {
  const q = useQuery({ queryKey: ['analytics', 'rating'], queryFn: api.rating });
  const [pick, setPick] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  if (q.isPending) return <p className="muted">Loading…</p>;
  if (q.isError) return <p className="error">{q.error.message}</p>;
  const { points, weeks } = q.data;
  const site = (s: string) => (s === 'chesscom' ? 'Chess.com' : s === 'lichess' ? 'Lichess' : s);
  const key = (p: { source: string; timeClass: string | null }) =>
    `${p.source}|${p.timeClass ?? '?'}`;
  const series = [...new Set(points.map(key))]
    .map((k) => ({ k, n: points.filter((p) => key(p) === k).length }))
    .sort((a, b) => b.n - a.n);
  const chosen = pick ?? series[0]?.k ?? null;
  const sixMonths = weeks[0] ? new Date(weeks[0].weekStart).getTime() : now;
  const mine = points.filter((p) => key(p) === chosen && new Date(p.date).getTime() >= sixMonths);
  // Start where the data starts (at most six months back), a few days before the first game.
  const from = mine[0]
    ? Math.max(sixMonths, new Date(mine[0].date).getTime() - 4 * 86_400_000)
    : sixMonths;
  const to = now;
  const pts = mine.map((p) => ({
    t: new Date(p.date).getTime(),
    value: p.rating,
    label: `${shortDate(p.date)}: ${p.rating}`,
  }));
  const bars = weeks
    .filter((w) => new Date(w.weekStart).getTime() + 7 * 86_400_000 > from)
    .map((w) => {
      const total = w.exercises + w.puzzles + w.cctv + w.playouts;
      return {
        t: new Date(w.weekStart).getTime(),
        value: total,
        label: `Week of ${shortDate(w.weekStart)}: ${total} (exercises ${w.exercises}, puzzles ${w.puzzles}, CCTV ${w.cctv}, play-outs ${w.playouts}) · ${w.games} games`,
      };
    });
  const first = pts[0]?.value;
  const lastPt = pts.at(-1)?.value;
  return (
    <>
      <div className="card">
        <div className="card-head">
          <h2>Rating</h2>
          {series.length > 1 && (
            <select
              value={chosen ?? ''}
              onChange={(e) => setPick(e.target.value)}
              aria-label="Rating pool"
            >
              {series.map((s) => {
                const [src, tc] = s.k.split('|');
                return (
                  <option key={s.k} value={s.k}>
                    {site(src!)} {tc} ({s.n} games)
                  </option>
                );
              })}
            </select>
          )}
        </div>
        {pts.length >= 2 ? (
          <>
            <RatingLine points={pts} from={from} to={to} ariaLabel="Rating over time" />
            <p className="takeaway">
              {first !== undefined &&
                lastPt !== undefined &&
                `${lastPt - first >= 0 ? 'Up' : 'Down'} ${Math.abs(lastPt - first)} points over ${pts.length} games.`}{' '}
              Ratings move slowly and jump around; judge the trend over months, not days.
            </p>
          </>
        ) : (
          <p className="muted">Not enough rated games in the last 6 months.</p>
        )}
      </div>
      <div className="card">
        <h2>Training per week</h2>
        <WeekBars bars={bars} from={from} to={to} ariaLabel="Training items per week" />
        <p className="muted small">
          Exercises, puzzles, CCTV positions and play-outs done in ChessLab each week. Hover a bar
          for the breakdown.
        </p>
      </div>
    </>
  );
}
