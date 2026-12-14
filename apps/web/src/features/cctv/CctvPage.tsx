import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { fenAfterUci, sanLine } from '@chesslab/chess-domain';
import type { CctvAttemptResponse, CctvPosition } from '@chesslab/api-contracts';
import { PlayLineButton } from '../../components/LinePlayer';
import { Board } from '../../components/Board';
import { api } from '../../lib/api';
import { formatDate } from '../../lib/format';

const STEPS = ['Observe', 'Threats', 'Candidates', 'Calculate'] as const;
const MAX_CANDIDATES = 3;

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
      <h1>Chess CCTV</h1>
      <p className="muted">
        A routine for every move: Observe what changed, look for Threats, list Candidates, then
        Calculate. You answer every step before seeing the engine.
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
            CCTV uses positions where you went wrong in your analysed games.{' '}
            <Link to="/games">Analyse some games</Link> first.
          </p>
        </div>
      )}
    </section>
  );
}

const toggle = (xs: string[], x: string) =>
  xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x];
const san = (fen: string, uci: string) => sanLine(fen, [uci], 1)[0] ?? uci;

function Routine({ p }: { p: CctvPosition }) {
  const qc = useQueryClient();
  const [started] = useState(() => Date.now());
  const [step, setStep] = useState(0);
  const [observed, setObserved] = useState<string[]>([]);
  const [threatened, setThreatened] = useState<string[]>([]);
  const [mateThreat, setMateThreat] = useState(false);
  const [candidates, setCandidates] = useState<string[]>([]);
  const [move, setMove] = useState<string | null>(null);
  const submit = useMutation({
    mutationFn: api.cctvAttempt,
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['dashboard'] }),
  });
  const result = submit.data;

  const afterMove = useMemo(() => (move ? fenAfterUci(p.fen, move) : null), [move, p.fen]);
  const lastMove = useMemo<[string, string]>(
    () => [p.lastMove.uci.slice(0, 2), p.lastMove.uci.slice(2, 4)],
    [p.lastMove.uci],
  );
  const moveSquares = useMemo<[string, string] | null>(
    () => (move ? [move.slice(0, 2), move.slice(2, 4)] : null),
    [move],
  );

  function send(reply: string | null) {
    if (!move) return;
    submit.mutate({
      exerciseId: p.exerciseId,
      observed,
      threatened,
      mateThreat,
      candidates,
      move,
      reply,
      timeMs: Date.now() - started,
    });
  }

  let board;
  let panel;
  if (result) {
    board = <Board fen={p.fen} orientation={p.sideToMove} lastMove={lastMove} />;
    panel = <Verdict r={result} fen={p.fen} orientation={p.sideToMove} />;
  } else if (step === 0) {
    board = (
      <Board
        fen={p.fen}
        orientation={p.sideToMove}
        lastMove={lastMove}
        marked={observed}
        onSquareClick={(sq) => setObserved((xs) => toggle(xs, sq))}
      />
    );
    panel = (
      <>
        <p>
          Your opponent just played <strong>{p.lastMove.san}</strong>. Which of your pieces does
          that move <em>newly</em> attack? Click them on the board (click again to unmark). Mark
          nothing if it attacks none.
        </p>
        <button className="button" onClick={() => setStep(1)}>
          Next: threats
        </button>
      </>
    );
  } else if (step === 1) {
    board = (
      <Board
        fen={p.fen}
        orientation={p.sideToMove}
        lastMove={lastMove}
        marked={threatened}
        onSquareClick={(sq) => setThreatened((xs) => toggle(xs, sq))}
      />
    );
    panel = (
      <>
        <p>
          What is your opponent threatening? Click every piece of yours they could win by capturing
          it.
        </p>
        <label className="check">
          <input
            type="checkbox"
            checked={mateThreat}
            onChange={(e) => setMateThreat(e.target.checked)}
          />
          They threaten checkmate
        </label>
        <div className="row">
          <button className="button secondary" onClick={() => setStep(0)}>
            Back
          </button>
          <button className="button" onClick={() => setStep(2)}>
            Next: candidates
          </button>
        </div>
      </>
    );
  } else if (step === 2) {
    board = (
      <Board
        key={`cand-${candidates.length}`}
        fen={p.fen}
        orientation={p.sideToMove}
        lastMove={lastMove}
        interactive={candidates.length < MAX_CANDIDATES}
        onMove={(uci) => setCandidates((xs) => (xs.includes(uci) ? xs : [...xs, uci]))}
      />
    );
    panel = (
      <>
        <p>
          Play up to {MAX_CANDIDATES} reasonable moves on the board. Each one is added to your list
          and the board resets.
        </p>
        <div className="chips" aria-label="Candidate moves">
          {candidates.length === 0 && <span className="muted">No candidates yet.</span>}
          {candidates.map((c) => (
            <span key={c} className="chip">
              {san(p.fen, c)}{' '}
              <button
                className="link"
                aria-label={`Remove ${san(p.fen, c)}`}
                onClick={() => setCandidates((xs) => xs.filter((x) => x !== c))}
              >
                ×
              </button>
            </span>
          ))}
        </div>
        <div className="row">
          <button className="button secondary" onClick={() => setStep(1)}>
            Back
          </button>
          <button className="button" disabled={candidates.length === 0} onClick={() => setStep(3)}>
            Next: calculate
          </button>
        </div>
      </>
    );
  } else if (!move || !afterMove) {
    board = <Board fen={p.fen} orientation={p.sideToMove} lastMove={lastMove} />;
    panel = (
      <>
        <p>Which candidate do you play?</p>
        <div className="chips">
          {candidates.map((c) => (
            <button key={c} className="button secondary" onClick={() => setMove(c)}>
              {san(p.fen, c)}
            </button>
          ))}
        </div>
        <button className="button secondary" onClick={() => setStep(2)}>
          Back
        </button>
      </>
    );
  } else {
    board = (
      <Board
        fen={afterMove}
        orientation={p.sideToMove}
        lastMove={moveSquares}
        interactive={!submit.isPending}
        onMove={(uci) => send(uci)}
      />
    );
    panel = (
      <>
        <p>
          You play <strong>{san(p.fen, move)}</strong>. What is your opponent&apos;s best reply?
          Play it on the board for them.
        </p>
        <div className="row">
          <button className="button secondary" onClick={() => setMove(null)}>
            Change move
          </button>
          <button
            className="button secondary"
            disabled={submit.isPending}
            onClick={() => send(null)}
          >
            I don&apos;t know
          </button>
        </div>
      </>
    );
  }

  return (
    <div className="training">
      {board}
      <div className="card">
        <ol className="steps" aria-label="Steps">
          {STEPS.map((s, i) => (
            <li
              key={s}
              className={!result && i === step ? 'active' : result || i < step ? 'done' : ''}
              aria-current={!result && i === step ? 'step' : undefined}
            >
              {i + 1}. {s}
            </li>
          ))}
        </ol>
        <p className="muted">
          vs {p.opponent}
          {p.playedAt ? ` · ${formatDate(p.playedAt)}` : ''} · you play{' '}
          {p.sideToMove === 'white' ? 'White' : 'Black'}
        </p>
        {panel}
        {submit.isError && <p className="error">{submit.error.message}</p>}
      </div>
    </div>
  );
}

const mark = (v: boolean | null) => (v === null ? '—' : v ? '✓ Yes' : '✗ No');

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
  const t = r.truth;
  const threatText = [
    ...t.mateThreats.map((m) => `mate with ${m.san}`),
    ...t.threatened.map((h) => `your ${h.role} on ${h.square}`),
  ];
  const rows: [string, boolean | null, string][] = [
    [
      'Saw what the move changed',
      r.result.observed,
      t.newlyAttacked.length
        ? `${t.lastMove.san} newly attacked ${t.newlyAttacked.join(', ')}.`
        : `${t.lastMove.san} attacked nothing new.`,
    ],
    [
      'Spotted the main threat',
      r.result.threatIdentified,
      threatText.length ? `Threats: ${threatText.join('; ')}.` : 'There was no direct threat.',
    ],
    [
      'Saw every hanging piece',
      r.result.hangingRecognised,
      t.threatened.length
        ? `Hanging: ${t.threatened.map((h) => `${h.role} on ${h.square}`).join(', ')}.`
        : 'Nothing was hanging.',
    ],
    [
      'Considered a good move',
      r.result.candidatesRelevant,
      `You considered ${r.candidatesSan.join(', ')}.`,
    ],
    [
      'Anticipated the best reply',
      r.result.replyAnticipated,
      r.expectedReply
        ? `After ${r.moveSan}, the best reply is ${r.expectedReply.san}${r.replySan ? `; you expected ${r.replySan}` : ''}.`
        : 'The engine has no line for your move, so this step is not graded.',
    ],
    [
      'Chose a sound move',
      r.result.decisionReasonable,
      r.result.moveGrade === 'best' ? 'You found the best move.' : `Best was ${r.best.san}.`,
    ],
  ];
  return (
    <div role="status">
      <table className="table verdicts">
        <tbody>
          {rows.map(([label, v, note]) => (
            <tr key={label}>
              <td>{label}</td>
              <td>
                <strong>{mark(v)}</strong>
              </td>
              <td className="muted">{note}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>{r.explanation}</p>
      {r.acceptableSan.length > 0 && (
        <p className="muted">Also fine: {r.acceptableSan.join(', ')}.</p>
      )}
      {r.lines.length > 0 && (
        <>
          <h3>Engine lines</h3>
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
        </>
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
