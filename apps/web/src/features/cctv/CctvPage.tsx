import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import {
  cctvFacts,
  fenAfterUci,
  gradeCctvList,
  sanLine,
  type CctvFacts,
  type CctvListResult,
  type CctvListStep,
} from '@chesslab/chess-domain';
import {
  CCTV_TARGET_MS,
  type CctvAttemptResponse,
  type CctvPosition,
} from '@chesslab/api-contracts';
import { PlayLineButton } from '../../components/LinePlayer';
import { Board } from '../../components/Board';
import { api } from '../../lib/api';
import { TrainTabs } from '../training/TrainTabs';

/** The routine, in order: forcing moves first, then make sure your own move is safe. */
export const CCTV_STEPS = [
  { key: 'checks', letter: 'C', title: 'Checks' },
  { key: 'captures', letter: 'C', title: 'Captures' },
  { key: 'threats', letter: 'T', title: 'Threats' },
  { key: 'vulnerabilities', letter: 'V', title: 'Vulnerabilities' },
] as const;

export function CctvPage() {
  const { data, isPending, isError, error } = useQuery({
    queryKey: ['cctv', 'next'],
    queryFn: api.cctvNext,
    refetchOnWindowFocus: false,
  });

  if (isPending) return <p className="muted">Loading…</p>;
  if (isError) return <p className="error">{error.message}</p>;

  return (
    <section>
      <h1>Training</h1>
      <TrainTabs />
      <p className="muted">
        Your routine before every move: <strong>Checks</strong>, <strong>Captures</strong>,{' '}
        <strong>Threats</strong>, then <strong>Vulnerabilities</strong>. Forcing moves first, and
        never play a move that leaves something open. Aim for {CCTV_TARGET_MS / 1000} seconds a
        position: fast enough to use in your games.
      </p>
      {data.position ? (
        <Routine
          key={`${data.position.exerciseId}-${data.position.attemptsBefore}`}
          p={data.position}
        />
      ) : (
        <div className="card">
          <p>No positions yet.</p>
          <p className="muted">
            CCTV uses positions from your analysed games.{' '}
            <Link to="/games">Analyse some games</Link> first.
          </p>
        </div>
      )}
    </section>
  );
}

const san = (fen: string, uci: string) => sanLine(fen, [uci], 1)[0] ?? uci;
const clock = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

function Timer({ since, stopped }: { since: number; stopped: number | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (stopped !== null) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [stopped]);
  const ms = (stopped ?? now) - since;
  return (
    <span className={`chip timer${ms > CCTV_TARGET_MS ? ' over' : ''}`} aria-label="Time taken">
      {clock(ms)} / {clock(CCTV_TARGET_MS)}
    </span>
  );
}

const PROMPT: Record<CctvListStep, { ask: string; none: string; done: string }> = {
  checks: {
    ask: 'Play every check you have, one at a time. Each one is added to your list and the board resets.',
    none: 'No checks',
    done: 'Done with checks',
  },
  captures: {
    ask: 'Now every capture, good or bad. Each one you play is added to your list.',
    none: 'No captures',
    done: 'Done with captures',
  },
  threats: {
    ask: 'Now quiet moves that threaten something: a move that would win material, or mate, if your opponent ignored it.',
    none: 'No threats',
    done: 'Done with threats',
  },
};

function Routine({ p }: { p: CctvPosition }) {
  const qc = useQueryClient();
  const [started] = useState(() => Date.now());
  const [step, setStep] = useState(0);
  const [lists, setLists] = useState<Record<CctvListStep, string[]>>({
    checks: [],
    captures: [],
    threats: [],
  });
  // A step's feedback shows once it is marked done (board facts only, no engine).
  const [checked, setChecked] = useState<Partial<Record<CctvListStep, CctvListResult>>>({});
  const [move, setMove] = useState<string | null>(null);
  const [claimsSafe, setClaimsSafe] = useState<boolean | null>(null);
  const [vulnerable, setVulnerable] = useState<string[]>([]);
  const [stoppedAt, setStoppedAt] = useState<number | null>(null);
  const facts = useMemo<CctvFacts>(() => cctvFacts(p.fen), [p.fen]);
  const submit = useMutation({
    mutationFn: api.cctvAttempt,
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['dashboard'] }),
  });
  const result = submit.data;

  const lastMove = useMemo<[string, string]>(
    () => [p.lastMove.uci.slice(0, 2), p.lastMove.uci.slice(2, 4)],
    [p.lastMove.uci],
  );
  const afterMove = useMemo(() => (move ? fenAfterUci(p.fen, move) : null), [move, p.fen]);

  function finish() {
    if (!move || claimsSafe === null) return;
    const end = Date.now();
    setStoppedAt(end);
    submit.mutate({
      exerciseId: p.exerciseId,
      ...lists,
      move,
      claimsSafe,
      vulnerable: claimsSafe ? [] : vulnerable,
      timeMs: end - started,
    });
  }

  let board;
  let panel;
  if (result) {
    board = <Board fen={p.fen} orientation={p.sideToMove} lastMove={lastMove} />;
    panel = <Verdict r={result} fen={p.fen} orientation={p.sideToMove} />;
  } else if (step < 3) {
    const key = CCTV_STEPS[step]!.key as CctvListStep;
    const listed = lists[key];
    const feedback = checked[key];
    board = (
      <Board
        key={`${key}-${listed.length}`}
        fen={p.fen}
        orientation={p.sideToMove}
        lastMove={lastMove}
        interactive={!feedback}
        onMove={(uci) =>
          setLists((l) => (l[key].includes(uci) ? l : { ...l, [key]: [...l[key], uci] }))
        }
      />
    );
    panel = (
      <>
        <p>
          Your opponent just played <strong>{p.lastMove.san}</strong>. {PROMPT[key].ask}
        </p>
        <div className="chips" aria-label={`Your ${key}`}>
          {listed.length === 0 && <span className="muted">Nothing listed yet.</span>}
          {listed.map((u) => (
            <span key={u} className="chip">
              {san(p.fen, u)}
              {!feedback && (
                <>
                  {' '}
                  <button
                    className="link"
                    aria-label={`Remove ${san(p.fen, u)}`}
                    onClick={() =>
                      setLists((l) => ({ ...l, [key]: l[key].filter((x) => x !== u) }))
                    }
                  >
                    ×
                  </button>
                </>
              )}
            </span>
          ))}
        </div>
        {feedback ? (
          <>
            <StepFeedback step={key} r={feedback} facts={facts} fen={p.fen} />
            <button className="button" onClick={() => setStep(step + 1)}>
              Next: {CCTV_STEPS[step + 1]!.title}
            </button>
          </>
        ) : (
          <button
            className="button"
            onClick={() =>
              setChecked((c) => ({ ...c, [key]: gradeCctvList(p.fen, facts, key, listed) }))
            }
          >
            {listed.length === 0 ? PROMPT[key].none : PROMPT[key].done}
          </button>
        )}
      </>
    );
  } else if (!move || !afterMove) {
    board = (
      <Board
        fen={p.fen}
        orientation={p.sideToMove}
        lastMove={lastMove}
        interactive
        onMove={(uci) => setMove(uci)}
      />
    );
    panel = (
      <p>
        Choose your move and play it on the board. Next you check it for vulnerabilities before it
        counts.
      </p>
    );
  } else {
    board = (
      <Board
        fen={afterMove}
        orientation={p.sideToMove}
        lastMove={[move.slice(0, 2), move.slice(2, 4)]}
        marked={claimsSafe === false ? vulnerable : []}
        onSquareClick={
          claimsSafe === false
            ? (sq) =>
                setVulnerable((xs) => (xs.includes(sq) ? xs.filter((x) => x !== sq) : [...xs, sq]))
            : undefined
        }
      />
    );
    panel = (
      <>
        <p>
          You play <strong>{san(p.fen, move)}</strong>. Now look at it from your opponent&apos;s
          side: their checks, their captures, their threats. Does your move leave anything hanging,
          or allow a mate or a fork?
        </p>
        <div className="row">
          <button
            className={`button ${claimsSafe === true ? '' : 'secondary'}`}
            aria-pressed={claimsSafe === true}
            onClick={() => setClaimsSafe(true)}
          >
            It&apos;s safe
          </button>
          <button
            className={`button ${claimsSafe === false ? '' : 'secondary'}`}
            aria-pressed={claimsSafe === false}
            onClick={() => setClaimsSafe(false)}
          >
            It leaves something open
          </button>
        </div>
        {claimsSafe === false && (
          <p className="muted">Click the pieces of yours it leaves open (click again to unmark).</p>
        )}
        <div className="row">
          <button
            className="button secondary"
            onClick={() => {
              setMove(null);
              setClaimsSafe(null);
              setVulnerable([]);
            }}
          >
            Change move
          </button>
          <button
            className="button"
            disabled={claimsSafe === null || submit.isPending}
            onClick={finish}
          >
            Finish and check
          </button>
        </div>
      </>
    );
  }

  return (
    <div className="training">
      {board}
      <div className="card">
        <div className="card-head">
          <ol className="steps cctv-steps" aria-label="Steps">
            {CCTV_STEPS.map((s, i) => (
              <li
                key={s.key}
                className={!result && i === step ? 'active' : result || i < step ? 'done' : ''}
                aria-current={!result && i === step ? 'step' : undefined}
              >
                <span className="letter">{s.letter}</span> {s.title}
              </li>
            ))}
          </ol>
          <Timer since={started} stopped={stoppedAt} />
        </div>
        <p className="muted">
          {p.gameName} · you play {p.sideToMove === 'white' ? 'White' : 'Black'}
        </p>
        {panel}
        {submit.isError && <p className="error">{submit.error.message}</p>}
      </div>
    </div>
  );
}

const VERDICT_TEXT = { wins: 'wins material', even: 'even trade', loses: 'loses material' };

function StepFeedback({
  step,
  r,
  facts,
  fen,
}: {
  step: CctvListStep;
  r: CctvListResult;
  facts: CctvFacts;
  fen: string;
}) {
  const names = (us: string[]) => us.map((u) => san(fen, u)).join(', ');
  const total = facts[step].length;
  return (
    <div className={`step-feedback ${r.ok ? 'ok' : 'bad'}`} role="status">
      <strong>{r.ok ? '✓ ' : '✗ '}</strong>
      {total === 0 ? `There were no ${step}.` : `You found ${r.found.length} of ${total} ${step}.`}
      {r.missed.length > 0 && <> Missed: {names(r.missed)}.</>}
      {r.wrong.length > 0 && (
        <>
          {' '}
          Not {step === 'threats' ? 'a threat' : step === 'checks' ? 'a check' : 'a capture'}:{' '}
          {names(r.wrong)}.
        </>
      )}
      {step === 'captures' && facts.captures.length > 0 && (
        <ul className="plain small">
          {facts.captures.map((c) => (
            <li key={c.uci}>
              {c.san}: {VERDICT_TEXT[c.verdict]}
            </li>
          ))}
        </ul>
      )}
      {step === 'threats' && facts.threats[0] && (
        <p className="small">
          Strongest: {facts.threats[0].san}
          {facts.threats[0].kind === 'mate'
            ? ', threatening mate.'
            : ` (threatens the ${facts.threats[0].target} on ${facts.threats[0].square}).`}
        </p>
      )}
    </div>
  );
}

const mark = (v: boolean) => (v ? '✓' : '✗');

export function Verdict({
  r,
  fen,
  orientation,
}: {
  r: CctvAttemptResponse;
  fen?: string;
  orientation?: 'white' | 'black';
}) {
  const qc = useQueryClient();
  const v = r.vulnerabilities;
  const list = (label: string, x: CctvAttemptResponse['result']['checks'], total: number) =>
    [
      total === 0 ? `No ${label}.` : `${x.found.length} of ${total} found.`,
      x.missed.length ? `Missed ${x.missed.map((m) => m.san).join(', ')}.` : '',
      x.wrong.length ? `Not ${label}: ${x.wrong.map((m) => m.san).join(', ')}.` : '',
    ]
      .filter(Boolean)
      .join(' ');
  const openings = [
    ...v.hanging.map((h) => `your ${h.role} on ${h.square} can be won`),
    ...v.mates.map((m) => `${m.san} is mate`),
    ...v.forks.map((f) => `${f.san} forks ${f.targets.join(' and ')}`),
  ];
  const rows: [string, string, boolean, string][] = [
    ['C', 'Checks', r.result.checks.ok, list('checks', r.result.checks, r.facts.checks.length)],
    [
      'C',
      'Captures',
      r.result.captures.ok,
      list('captures', r.result.captures, r.facts.captures.length),
    ],
    [
      'T',
      'Threats',
      r.result.threats.ok,
      list('threats', r.result.threats, r.facts.threats.length),
    ],
    [
      'V',
      `${r.moveSan} was safe`,
      r.result.safeMove,
      openings.length ? `${openings.join('; ')}.` : 'Nothing hanging, no mate, no fork.',
    ],
    [
      'V',
      'You judged it right',
      r.result.vulnAware,
      r.result.vulnAware ? 'Your verdict matched the board.' : 'Your verdict did not match.',
    ],
  ];
  return (
    <div role="status">
      <p>
        Time: <strong>{clock(r.timeMs)}</strong>{' '}
        <span className="muted">
          (target {clock(r.targetMs)}
          {r.timeMs <= r.targetMs ? ', on pace' : ', keep practising to get quicker'})
        </span>
      </p>
      <table className="table verdicts">
        <tbody>
          {rows.map(([letter, label, ok, note]) => (
            <tr key={label}>
              <td>
                <span className="letter">{letter}</span> {label}
              </td>
              <td>
                <strong className={ok ? 'good' : 'bad'}>{mark(ok)}</strong>
              </td>
              <td className="muted">{note}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3>The engine&apos;s view</h3>
      <p>
        {r.result.moveGrade === 'best'
          ? `${r.moveSan} was the best move.`
          : r.result.moveGrade === 'acceptable'
            ? `${r.moveSan} was fine. The best was ${r.best.san}.`
            : `The best was ${r.best.san}.`}{' '}
        {r.explanation}
      </p>
      {r.acceptableSan.length > 0 && (
        <p className="muted">Also fine: {r.acceptableSan.join(', ')}.</p>
      )}
      {r.lines.length > 0 && (
        <ol className="pv">
          {r.lines.map((l, i) => (
            <li key={i}>
              <span className="line">{l.join(' ')}</span>
              {fen && (
                <PlayLineButton
                  line={{ fen, san: l, title: `Engine line ${i + 1}`, orientation }}
                />
              )}
            </li>
          ))}
        </ol>
      )}
      {r.gameMoveSan && <p className="muted">In the game you played {r.gameMoveSan}.</p>}
      <button
        className="button"
        onClick={() => void qc.invalidateQueries({ queryKey: ['cctv', 'next'] })}
      >
        Next position
      </button>
    </div>
  );
}
