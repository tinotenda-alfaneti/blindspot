import { Fragment, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import type { InsightExample, InsightsResponse, InsightStat } from '@blindspot/api-contracts';
import { CountUp } from '../../components/motion';
import { api } from '../../lib/api';

type Section = 'openings' | 'tactics' | 'strategy' | 'endgames';
const SECTIONS: [Section, string][] = [
  ['openings', 'Openings'],
  ['tactics', 'Tactics'],
  ['strategy', 'Strategy'],
  ['endgames', 'Endgames'],
];

const TACTIC_LABELS: Record<string, [found: string, allowed: string]> = {
  checkmate: ['Checkmates', 'Checkmates'],
  free_piece: ['Free pieces', 'Hung pieces'],
  fork: ['Forks', 'Forks'],
  pin: ['Pins and skewers', 'Pins and skewers'],
  discovery: ['Discovered attacks', 'Discovered attacks'],
  defender: ['Removing the defender', 'Removing the defender'],
  trapped: ['Trapped pieces', 'Trapped pieces'],
  other: ['Other tactics', 'Other tactics'],
};
const ENDGAME_LABELS: Record<string, string> = {
  pawn: 'King and pawn',
  rook: 'Rook',
  queen: 'Queen',
  minor: 'Bishop and knight',
  other: 'Mixed pieces',
};
const STRUCTURE_LABELS: [InsightsResponse['strategy'][number]['structure'], string][] = [
  ['all', 'All'],
  ['open', 'Open'],
  ['semi_open', 'Semi-open'],
  ['closed', 'Closed'],
];

const pct = (v: number) => `${Math.round(v * 100)}%`;
const acc = (v: number) => `${v.toFixed(1)}%`;
const per10 = (v: number) => v.toFixed(1);

/** Accuracy, openings, tactics, strategy and endgames from your analysed games. */
export function InsightsTab() {
  const q = useQuery({ queryKey: ['analytics', 'insights'], queryFn: api.insights });
  const [section, setSection] = useState<Section>('openings');
  if (q.isPending) return <p className="muted">Loading…</p>;
  if (q.isError) return <p className="error">{q.error.message}</p>;
  const r = q.data;
  if (r.games.analysed === 0)
    return (
      <div className="card">
        <p className="muted">No analysed games yet. Analyse some games to see these stats.</p>
      </div>
    );
  return (
    <>
      <div className="kpis insight-kpis">
        <PhaseTile title="Accuracy" stat={r.phases.overall} />
        <PhaseTile title="Opening" stat={r.phases.opening} />
        <PhaseTile title="Middlegame" stat={r.phases.middlegame} />
        <PhaseTile title="Endgame" stat={r.phases.endgame} />
      </div>
      <div className="segmented" role="tablist" aria-label="Insights sections">
        {SECTIONS.map(([s, label]) => (
          <button
            key={s}
            role="tab"
            aria-selected={section === s}
            className={section === s ? 'active' : ''}
            onClick={() => setSection(s)}
          >
            {label}
          </button>
        ))}
      </div>
      <div key={section}>
        {section === 'openings' && <Openings r={r} />}
        {section === 'tactics' && <Tactics r={r} />}
        {section === 'strategy' && <Strategy r={r} />}
        {section === 'endgames' && <Endgames r={r} />}
      </div>
      <p className="muted small">
        Over your {r.games.analysed} analysed games in scope; "Last {r.games.recent}" is your most
        recent games. Accuracy uses Lichess' formula on our own Stockfish evals, so it won't match
        Chess.com's numbers exactly.
      </p>
    </>
  );
}

function PhaseTile({ title, stat }: { title: string; stat: InsightStat }) {
  return (
    <div className="card kpi">
      <div className="kpi-title">{title}</div>
      <div className="stat">
        {stat.all === null ? '—' : <CountUp value={stat.all} format={acc} />}
      </div>
      <Change stat={stat} format={acc} prefix="Last 10: " />
    </div>
  );
}

/** Last 10 games against all of them. */
function Change({
  stat,
  format,
  lowerIsBetter = false,
  neutral = false,
  prefix = '',
}: {
  stat: InsightStat;
  format: (v: number) => string;
  lowerIsBetter?: boolean;
  /** Neither direction is better: no colour. */
  neutral?: boolean;
  prefix?: string;
}) {
  if (stat.all === null || stat.recent === null)
    return <span className="delta delta-flat">No recent games</span>;
  const d = stat.recent - stat.all;
  const flat = neutral || Math.abs(d) < Math.max(0.005, Math.abs(stat.all) * 0.02);
  const better = lowerIsBetter ? d < 0 : d > 0;
  return (
    <span className={`delta delta-${flat ? 'flat' : better ? 'better' : 'worse'}`}>
      {prefix}
      {format(stat.recent)}
    </span>
  );
}

interface Row {
  key: string;
  label: string;
  stat: InsightStat;
  /** What n counts ("12 chances"). */
  count?: string;
  examples?: InsightExample[];
  examplesTitle?: string;
  /** Overrides the table's format for this row. */
  format?: (v: number) => string;
  lowerIsBetter?: boolean;
  neutral?: boolean;
}

/** Stat | All games | Last 10, with an optional list of games to open. */
function StatTable({
  rows,
  format,
  lowerIsBetter = false,
  head = 'Stat',
}: {
  rows: Row[];
  format: (v: number) => string;
  lowerIsBetter?: boolean;
  head?: string;
}) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <table className="table insight-table">
      <thead>
        <tr>
          <th>{head}</th>
          <th className="num">All games</th>
          <th className="num">Last 10</th>
          <th aria-label="Examples" />
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <Fragment key={row.key}>
            <tr>
              <td>
                {row.label}
                {row.count && <div className="muted small">{row.count}</div>}
              </td>
              <td className="num">
                {row.stat.all === null ? '—' : (row.format ?? format)(row.stat.all)}
              </td>
              <td className="num">
                {row.stat.recent === null ? (
                  '—'
                ) : (
                  <Change
                    stat={row.stat}
                    format={row.format ?? format}
                    lowerIsBetter={row.lowerIsBetter ?? lowerIsBetter}
                    neutral={row.neutral}
                  />
                )}
              </td>
              <td className="num">
                {row.examples && row.examples.length > 0 && (
                  <button
                    className="link-button"
                    aria-expanded={open === row.key}
                    onClick={() => setOpen(open === row.key ? null : row.key)}
                  >
                    {open === row.key ? 'Hide' : 'Show'}
                  </button>
                )}
              </td>
            </tr>
            {open === row.key && row.examples && (
              <tr className="insight-examples">
                <td colSpan={4}>
                  {row.examplesTitle && <div className="muted small">{row.examplesTitle}</div>}
                  <ExampleList examples={row.examples} />
                </td>
              </tr>
            )}
          </Fragment>
        ))}
      </tbody>
    </table>
  );
}

function ExampleList({ examples }: { examples: InsightExample[] }) {
  return (
    <ul className="plain insight-example-list">
      {examples.map((e) => (
        <li key={`${e.gameId}:${e.ply}`}>
          <Link to={`/games/${e.gameId}?ply=${e.ply - 1}`}>{e.gameName}</Link>
          <span className="muted">{e.move}</span>
        </li>
      ))}
    </ul>
  );
}

function Card({ title, children, note }: { title: string; children: ReactNode; note?: string }) {
  return (
    <div className="card">
      <h2>{title}</h2>
      {children}
      {note && <p className="muted small">{note}</p>}
    </div>
  );
}

function Openings({ r }: { r: InsightsResponse }) {
  const [color, setColor] = useState<'white' | 'black'>('white');
  const rows = r.openings.byOpening.filter((o) => o.color === color);
  return (
    <>
      <Card
        title="Opening stats"
        note="The opening runs to move 12, or until only a few pieces are left. Book moves follow a named line from Lichess' opening list (transpositions count); the book ends at the first move off every named line."
      >
        <StatTable
          format={acc}
          rows={[
            { key: 'accuracy', label: 'Opening accuracy', stat: r.openings.accuracy },
            {
              key: 'mistakes',
              label: 'Mistakes and blunders per game',
              stat: r.openings.mistakesPerGame,
              count: `${r.openings.mistakesPerGame.n} in all`,
              format: (v) => v.toFixed(2),
              lowerIsBetter: true,
            },
            {
              key: 'book',
              label: 'Book moves per game',
              stat: r.openings.bookMoves,
              format: (v) => v.toFixed(1),
            },
            {
              key: 'left',
              label: 'You left the book first',
              stat: r.openings.leftFirst,
              count: 'Share of games',
              format: pct,
              neutral: true,
            },
            {
              key: 'oob',
              label: 'Your first move out of the book',
              stat: r.openings.outOfBookAccuracy,
              count: `Accuracy, ${r.openings.outOfBookAccuracy.n} games`,
              examples: r.openings.outOfBookMistakes,
              examplesTitle: 'Recent games where it was a mistake or blunder',
            },
          ]}
        />
      </Card>
      <Card title="Performance by opening">
        <div className="segmented" role="group" aria-label="You played as">
          {(['white', 'black'] as const).map((c) => (
            <button
              key={c}
              aria-pressed={color === c}
              className={color === c ? 'active' : ''}
              onClick={() => setColor(c)}
            >
              As {c === 'white' ? 'White' : 'Black'}
            </button>
          ))}
        </div>
        {rows.length === 0 ? (
          <p className="muted">No analysed games with this colour.</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Opening</th>
                <th className="num">Games</th>
                <th className="num">Win %</th>
                <th className="num">Book moves</th>
                <th className="num">Accuracy</th>
                <th className="num">In the opening</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((o) => (
                <tr key={o.name}>
                  <td>
                    {o.name}
                    {o.variation && o.variation !== o.name && (
                      <div className="muted small">Mostly {o.variation}</div>
                    )}
                  </td>
                  <td className="num">{o.games}</td>
                  <td className="num">{pct(o.wins / o.games)}</td>
                  <td className="num">{o.bookMoves === null ? '—' : o.bookMoves.toFixed(1)}</td>
                  <td className="num">{o.accuracy === null ? '—' : acc(o.accuracy)}</td>
                  <td className="num">
                    {o.openingAccuracy === null ? '—' : acc(o.openingAccuracy)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}

function Tactics({ r }: { r: InsightsResponse }) {
  const [view, setView] = useState<'found' | 'allowed'>('found');
  const found = [...r.tactics.found].sort((a, b) => b.stat.n - a.stat.n);
  const allowed = [...r.tactics.allowed].sort((a, b) => b.stat.n - a.stat.n);
  return (
    <Card
      title="Tactics"
      note={
        view === 'found'
          ? 'A chance: your opponent’s last move gave something away and the best line mates within 5 moves or wins at least 2 pawns of material. Found means your move kept the win (lost under 10% win chances).'
          : 'The same test from your opponent’s side: your move gave them a tactic, whether or not they played it.'
      }
    >
      <div className="segmented" role="group" aria-label="Found or allowed">
        {(['found', 'allowed'] as const).map((v) => (
          <button
            key={v}
            aria-pressed={view === v}
            className={view === v ? 'active' : ''}
            onClick={() => setView(v)}
          >
            {v === 'found' ? 'Found' : 'Allowed'}
          </button>
        ))}
      </div>
      {view === 'found' ? (
        found.length === 0 ? (
          <p className="muted">No tactical chances found yet.</p>
        ) : (
          <StatTable
            head="Tactic (found)"
            format={pct}
            rows={found.map((t) => ({
              key: t.kind,
              label: TACTIC_LABELS[t.kind]![0],
              stat: t.stat,
              count: `${t.stat.n} chance${t.stat.n === 1 ? '' : 's'}`,
              examples: t.missed,
              examplesTitle: 'Missed (newest first): the move you could have played',
            }))}
          />
        )
      ) : allowed.length === 0 ? (
        <p className="muted">You haven't allowed any tactics yet.</p>
      ) : (
        <StatTable
          head="Tactic (per 10 games)"
          format={per10}
          lowerIsBetter
          rows={allowed.map((t) => ({
            key: t.kind,
            label: TACTIC_LABELS[t.kind]![1],
            stat: t.stat,
            count: `${t.stat.n} in all`,
            examples: t.examples,
            examplesTitle: 'Newest first: your opponent’s winning move',
          }))}
        />
      )}
    </Card>
  );
}

function Strategy({ r }: { r: InsightsResponse }) {
  const [structure, setStructure] = useState<(typeof STRUCTURE_LABELS)[number][0]>('all');
  const s = r.strategy.find((x) => x.structure === structure)!;
  return (
    <Card
      title="Strategy"
      note="Middlegame moves only. Worse and better mean clearly so (about 1.7 pawns); lost and won positions are left out. Closed: a white and a black pawn block each other on the d- or e-file. Open: at most two centre pawns left. Semi-open: the rest."
    >
      <div className="segmented" role="group" aria-label="Pawn structure">
        {STRUCTURE_LABELS.map(([k, label]) => (
          <button
            key={k}
            aria-pressed={structure === k}
            className={structure === k ? 'active' : ''}
            onClick={() => setStructure(k)}
          >
            {label}
          </button>
        ))}
      </div>
      {s.moves === 0 ? (
        <p className="muted">No middlegame moves with this structure yet.</p>
      ) : (
        <StatTable
          head="Accuracy"
          format={acc}
          rows={[
            { key: 'overall', label: 'Overall', stat: s.overall },
            { key: 'defending', label: 'Defending (when worse)', stat: s.defending },
            { key: 'balanced', label: 'Balanced positions', stat: s.balanced },
            { key: 'pressing', label: 'Pressing (when better)', stat: s.pressing },
            { key: 'pawn', label: 'Pawn moves', stat: s.pawnMoves },
            { key: 'piece', label: 'Piece moves', stat: s.pieceMoves },
          ].map((row) => ({ ...row, count: `${row.stat.n} moves` }))}
        />
      )}
    </Card>
  );
}

const FROM_LABELS = {
  better: 'From a better position',
  equal: 'From an equal position',
  worse: 'From a worse position',
};

function Endgames({ r }: { r: InsightsResponse }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      <Card
        title="Endgame results"
        note="Where you stood when the endgame began (at most 6 pieces besides kings and pawns): better or worse by about 1.7 pawns or more."
      >
        <table className="table">
          <thead>
            <tr>
              <th>Endgame</th>
              <th className="num">Games</th>
              <th className="num">Won</th>
              <th className="num">Drawn</th>
              <th className="num">Lost</th>
              <th aria-label="Games" />
            </tr>
          </thead>
          <tbody>
            {r.endgames.fromPosition.map((f) => (
              <Fragment key={f.from}>
                <tr>
                  <td>{FROM_LABELS[f.from]}</td>
                  <td className="num">{f.games}</td>
                  <td className="num">{f.games ? pct(f.wins / f.games) : '—'}</td>
                  <td className="num">{f.games ? pct(f.draws / f.games) : '—'}</td>
                  <td className="num">{f.games ? pct(f.losses / f.games) : '—'}</td>
                  <td className="num">
                    {f.games > 0 && (
                      <button
                        className="link-button"
                        aria-expanded={open === f.from}
                        onClick={() => setOpen(open === f.from ? null : f.from)}
                      >
                        {open === f.from ? 'Hide' : 'Show'}
                      </button>
                    )}
                  </td>
                </tr>
                {open === f.from && (
                  <tr className="insight-examples">
                    <td colSpan={6}>
                      <ul className="plain insight-example-list">
                        {f.list.map((g) => (
                          <li key={g.gameId}>
                            <Link to={`/games/${g.gameId}`}>{g.gameName}</Link>
                            <span className="muted">
                              {g.points === 1 ? 'Won' : g.points === 0 ? 'Lost' : 'Drawn'}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </Card>
      <Card title="Endgame accuracy by type">
        <StatTable
          head="Endgame"
          format={acc}
          rows={[
            { key: 'all', label: 'Overall', stat: r.endgames.accuracy },
            ...r.endgames.byKind.map((k) => ({
              key: k.kind,
              label: ENDGAME_LABELS[k.kind]!,
              stat: k.stat,
            })),
          ].map((row) => ({ ...row, count: `${row.stat.n} moves` }))}
        />
      </Card>
    </>
  );
}
