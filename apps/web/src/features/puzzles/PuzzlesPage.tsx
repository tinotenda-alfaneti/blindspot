import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fenAfterUci } from '@chesslab/chess-domain';
import type {
  PuzzleAttemptResponse,
  PuzzleDto,
  PuzzleMode,
  PuzzleStatusResponse,
  WoodpeckerSetDto,
} from '@chesslab/api-contracts';
import { Board } from '../../components/Board';
import { BarList } from '../../components/charts/TrendChart';
import { PlayLineButton } from '../../components/LinePlayer';
import { api } from '../../lib/api';

const MODES: [PuzzleMode, string][] = [
  ['focus', 'Your weaknesses'],
  ['mixed', 'Mixed'],
  ['review', 'Missed before'],
  ['woodpecker', 'Woodpecker'],
];

const clock = (ms: number) => {
  const s = Math.round(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}:${String(s % 60).padStart(2, '0')}`;
};
const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)}%`);

export function PuzzlesPage() {
  const status = useQuery({ queryKey: ['puzzles', 'status'], queryFn: api.puzzles });
  const [mode, setMode] = useState<PuzzleMode>('focus');
  const [setId, setSetId] = useState<string | null>(null);
  const s = status.data;

  return (
    <section>
      <div className="page-head">
        <h1>Puzzles</h1>
        {s && s.installed > 0 && (
          <span className="muted session-line">
            Puzzle rating <strong>{s.rating}</strong> · {s.attempts} solved or tried · last 50:{' '}
            {pct(s.recentRate)}
          </span>
        )}
      </div>
      {status.isError && <p className="error">{status.error.message}</p>}
      {s && s.installed === 0 && <SetupCard />}
      {s && s.installed > 0 && (
        <>
          <p className="muted">
            Puzzles from the Lichess puzzle database, stored on this computer.{' '}
            {s.focusThemes.length > 0 && (
              <>Your weaknesses mode picks from: {s.focusThemes.map((t) => t.label).join(', ')}.</>
            )}
          </p>
          <div className="segmented" role="tablist" aria-label="Puzzle mode">
            {MODES.map(([m, label]) => (
              <button
                key={m}
                role="tab"
                aria-selected={mode === m}
                className={mode === m ? 'active' : ''}
                onClick={() => {
                  setMode(m);
                  setSetId(null);
                }}
              >
                {label}
                {m === 'review' && s.reviewsDue > 0 && ` · ${s.reviewsDue}`}
              </button>
            ))}
          </div>
          <div className="tab-panel" role="tabpanel" key={`${mode}-${setId}`}>
            {mode === 'woodpecker' && !setId ? (
              <WoodpeckerPanel sets={s.sets} onPlay={setSetId} />
            ) : (
              <Runner mode={mode} setId={setId} onBack={() => setSetId(null)} />
            )}
          </div>
          <ThemeCard s={s} />
        </>
      )}
    </section>
  );
}

function SetupCard() {
  return (
    <div className="card">
      <h2>Set up the puzzle library</h2>
      <p>
        ChessLab uses the free Lichess puzzle database (public domain, about 5 million rated puzzles
        tagged by theme). It is one file that you download yourself; after that, everything runs on
        this computer and ChessLab never contacts Lichess.
      </p>
      <ol>
        <li>
          Download <code>lichess_db_puzzle.csv.zst</code> from database.lichess.org (the Puzzles
          section; a few hundred MB).
        </li>
        <li>
          In the project folder, run:
          <pre>npm run puzzles:import -- C:\path\to\lichess_db_puzzle.csv.zst</pre>
          It keeps well-tested puzzles rated 400–2400, takes a few minutes, and says how many it
          kept.
        </li>
        <li>Reload this page.</li>
      </ol>
    </div>
  );
}

function Runner({
  mode,
  setId,
  onBack,
}: {
  mode: PuzzleMode;
  setId: string | null;
  onBack: () => void;
}) {
  const next = useQuery({
    queryKey: ['puzzles', 'next', mode, setId],
    queryFn: () => api.puzzleNext(mode, setId ?? undefined),
    refetchOnWindowFocus: false,
  });
  if (next.isPending) return <p className="muted">Loading…</p>;
  if (next.isError) return <p className="error">{next.error.message}</p>;
  if (!next.data.puzzle)
    return (
      <div className="card empty">
        <p>{next.data.reason}</p>
        {setId && (
          <button className="button secondary" onClick={onBack}>
            Back to sets
          </button>
        )}
      </div>
    );
  return (
    <LibraryPuzzle
      key={next.data.puzzle.id}
      p={next.data.puzzle}
      onBack={setId ? onBack : undefined}
    />
  );
}

interface Shown {
  uci: string;
  fen: string;
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function LibraryPuzzle({ p, onBack }: { p: PuzzleDto; onBack?: () => void }) {
  const qc = useQueryClient();
  const startFen = fenAfterUci(p.fen, p.lastMove) ?? p.fen;
  const [ready, setReady] = useState(false);
  const [started, setStarted] = useState(0);
  const [mine, setMine] = useState<string[]>([]);
  const [shown, setShown] = useState<Shown[]>([]);
  const [pending, setPending] = useState<Shown | null>(null);
  const [missed, setMissed] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [usedHint, setUsedHint] = useState(false);
  const [message, setMessage] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<null | 'solved' | 'missed'>(null);
  const attempt = useMutation({
    mutationFn: api.puzzleAttempt,
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['puzzles', 'status'] }),
  });

  // Show the position, then the opponent's move that sets the puzzle.
  useEffect(() => {
    const t = setTimeout(() => {
      setReady(true);
      setStarted(Date.now());
    }, 700);
    return () => clearTimeout(t);
  }, []);

  const finish = (solved: boolean) => {
    setDone(solved ? 'solved' : 'missed');
    attempt.mutate({
      puzzleId: p.id,
      mode: p.mode,
      setId: p.setId,
      solved,
      timeMs: Date.now() - started,
    });
  };

  const current = shown.at(-1)?.fen ?? startFen;
  async function onMove(uci: string) {
    if (busy || done) return;
    const after = fenAfterUci(current, uci);
    if (!after) return;
    setPending({ uci, fen: after });
    setBusy(true);
    try {
      const r = await api.libraryCheck(p.id, [...mine, uci]);
      setHint(null);
      if (r.status === 'wrong') {
        setMissed(true);
        setMessage({ tone: 'bad', text: 'Not the move. Try again, or show the solution.' });
        await wait(550);
        setPending(null);
        return;
      }
      setPending(null);
      const played = [...shown, { uci, fen: after }];
      setMine((m) => [...m, uci]);
      setShown(played);
      if (r.status === 'solved') {
        setMessage(null);
        finish(!missed && !usedHint);
        return;
      }
      setMessage({ tone: 'good', text: `Good. ${r.reply.san}. Keep going.` });
      await wait(400);
      setShown([...played, { uci: r.reply.uci, fen: fenAfterUci(after, r.reply.uci) ?? after }]);
    } catch (e) {
      setPending(null);
      setMessage({ tone: 'bad', text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  const fen = !ready ? p.fen : (pending?.fen ?? current);
  const last = !ready ? null : (pending ?? shown.at(-1) ?? { uci: p.lastMove, fen: startFen });
  const result = attempt.data;

  return (
    <div className="training">
      <Board
        fen={fen}
        orientation={p.side}
        interactive={ready && !done && !busy && fen.split(' ')[1] === p.side[0]}
        lastMove={last ? [last.uci.slice(0, 2), last.uci.slice(2, 4)] : null}
        hint={done ? null : hint}
        onMove={(u) => void onMove(u)}
      />
      <div>
        <div className="card">
          <p>
            {p.mode === 'woodpecker' ? (
              <span className="chip">
                Cycle {p.cycle} · puzzle {p.index} of {p.setSize}
              </span>
            ) : (
              <span className="chip">{MODES.find(([m]) => m === p.mode)?.[1]}</span>
            )}
          </p>
          <h2>
            {p.side === 'white' ? 'White' : 'Black'} to move: find the best
            {p.playerMoves > 1 ? ` ${p.playerMoves}-move sequence` : ' move'}
          </h2>
          {!done && (
            <>
              <div className="puzzle-progress" aria-label="Moves found">
                {Array.from({ length: p.playerMoves }, (_, i) => (
                  <span key={i} className={i < mine.length ? 'done' : ''} />
                ))}
              </div>
              {message && (
                <p className={`puzzle-msg ${message.tone}`} role="status">
                  {message.text}
                </p>
              )}
              <div className="row">
                <button
                  className="button secondary"
                  disabled={busy || !ready}
                  onClick={() =>
                    void api.libraryHint(p.id, mine.length).then((h) => {
                      setUsedHint(true);
                      setHint(h.square);
                    })
                  }
                >
                  Hint
                </button>
                <button className="button secondary" disabled={busy} onClick={() => finish(false)}>
                  Show solution
                </button>
                {onBack && (
                  <button className="button secondary" onClick={onBack}>
                    Stop
                  </button>
                )}
              </div>
            </>
          )}
          {attempt.isError && <p className="error">{attempt.error.message}</p>}
        </div>
        {done && result && (
          <PuzzleResult
            r={result}
            solved={done === 'solved'}
            mode={p.mode}
            orientation={p.side}
            onNext={() => void qc.invalidateQueries({ queryKey: ['puzzles', 'next'] })}
          />
        )}
      </div>
    </div>
  );
}

function PuzzleResult({
  r,
  solved,
  mode,
  orientation,
  onNext,
}: {
  r: PuzzleAttemptResponse;
  solved: boolean;
  mode: PuzzleMode;
  orientation: 'white' | 'black';
  onNext: () => void;
}) {
  const delta = r.ratingAfter - r.ratingBefore;
  return (
    <div className={`card feedback-${solved ? 'best' : 'incorrect'}`} role="status">
      <h2>{solved ? 'Solved!' : 'Missed. It comes back tomorrow.'}</h2>
      <p>
        Solution: <span className="line">{r.solutionSan.join(' ')}</span>{' '}
        <PlayLineButton
          label="Play"
          line={{ fen: r.startFen, san: r.solutionSan, title: 'Solution', orientation }}
        />
      </p>
      <p className="muted">
        Puzzle rated {r.puzzleRating}
        {(mode === 'focus' || mode === 'mixed') &&
          ` · your rating ${r.ratingAfter} (${delta >= 0 ? '+' : ''}${delta})`}
        {r.nextReviewDays && solved ? ` · review in ${r.nextReviewDays} days` : ''}
      </p>
      <div className="chips">
        {r.themes
          .filter(
            (t) =>
              !['short', 'long', 'veryLong', 'oneMove', 'middlegame', 'opening', 'master'].includes(
                t.theme,
              ),
          )
          .map((t) => (
            <span key={t.theme} className="chip">
              {t.label}
            </span>
          ))}
      </div>
      <button className="button" onClick={onNext} autoFocus>
        Next puzzle
      </button>
    </div>
  );
}

function WoodpeckerPanel({
  sets,
  onPlay,
}: {
  sets: WoodpeckerSetDto[];
  onPlay: (id: string) => void;
}) {
  const qc = useQueryClient();
  const [size, setSize] = useState(100);
  const create = useMutation({
    mutationFn: () => api.createWoodpecker(size),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['puzzles', 'status'] });
      onPlay(r.id);
    },
  });
  return (
    <div className="card">
      <h2>Woodpecker method</h2>
      <p>
        One fixed set of puzzles a bit below your level, mostly from your weak themes. Solve the
        whole set, then solve it again, faster. Aim to halve your time each cycle: the patterns
        become automatic, which is what you need at the board.
      </p>
      {sets.length > 0 && (
        <table className="table">
          <thead>
            <tr>
              <th>Set</th>
              <th>Cycles</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {sets.map((s) => {
              const last = s.cycles.at(-1);
              const nextCycle = !last ? 1 : last.finishedAt ? last.cycle + 1 : last.cycle;
              return (
                <tr key={s.id}>
                  <td>
                    {s.name}
                    <div className="muted small">{s.size} puzzles</div>
                  </td>
                  <td>
                    {s.cycles.length === 0 && <span className="muted">Not started</span>}
                    {s.cycles.map((c) => (
                      <div key={c.cycle} className="small">
                        Cycle {c.cycle}: {c.done}/{s.size} ·{' '}
                        {pct(c.done ? c.solved / c.done : null)} right · {clock(c.timeMs)}
                        {c.finishedAt ? ' · done' : ''}
                      </div>
                    ))}
                  </td>
                  <td>
                    <button className="button" onClick={() => onPlay(s.id)}>
                      {last && !last.finishedAt ? 'Continue' : `Start cycle ${nextCycle}`}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <div className="row">
        <label>
          New set of{' '}
          <select value={size} onChange={(e) => setSize(Number(e.target.value))}>
            {[50, 100, 200, 300].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>{' '}
          puzzles
        </label>
        <button
          className="button secondary"
          onClick={() => create.mutate()}
          disabled={create.isPending}
        >
          Create set
        </button>
      </div>
      {create.isError && <p className="error">{create.error.message}</p>}
    </div>
  );
}

function ThemeCard({ s }: { s: PuzzleStatusResponse }) {
  const rows = s.themeStats.filter((t) => t.attempts >= 3);
  if (!rows.length) return null;
  const weakest = [...rows].sort((a, b) => a.solved / a.attempts - b.solved / b.attempts)[0]!;
  return (
    <div className="card">
      <h2>By theme</h2>
      <BarList
        max={1}
        rows={rows.map((t) => ({
          label: `${t.label} (${t.attempts})`,
          value: t.solved / t.attempts,
        }))}
        format={(v) => pct(v)}
      />
      <p className="takeaway">
        Weakest theme so far: <strong>{weakest.label}</strong> (
        {pct(weakest.solved / weakest.attempts)} solved first time).
      </p>
    </div>
  );
}
