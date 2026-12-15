import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { fenAfterUci, replaySan } from '@chesslab/chess-domain';
import type { AttemptResponse, ExerciseDto } from '@chesslab/api-contracts';
import { Icon } from '../../components/Icon';
import { PlayLineButton } from '../../components/LinePlayer';
import { Board } from '../../components/Board';
import { api } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { categoryLabel } from '../../lib/labels';
import { LichessPractice } from './LichessPractice';
import { TrainTabs } from './TrainTabs';

export function TrainingPage() {
  const { data, isPending, isError, error } = useQuery({
    queryKey: ['training', 'next'],
    queryFn: api.trainingNext,
    refetchOnWindowFocus: false,
  });

  if (isPending) return <p className="muted">Loading…</p>;
  if (isError) return <p className="error">{error.message}</p>;

  return (
    <section>
      <div className="page-head">
        <h1>Training</h1>
        <TrainTabs />
        <span className="muted session-line">
          Today: {data.session.reviews} review{data.session.reviews === 1 ? '' : 's'} ·{' '}
          {data.session.newLeft} new
          {data.session.backlog > 0 && <> · {data.session.backlog} waiting for later days</>}
        </span>
      </div>
      {data.exercise ? (
        // Keyed by exercise so each one starts with fresh state and timer.
        <Exercise
          key={data.exercise.id}
          exercise={data.exercise}
          focusRank={data.session.focus.indexOf(data.exercise.category)}
        />
      ) : (
        <div className="card empty">
          <div className="empty-icon">
            <Icon name="check" size={28} />
          </div>
          <h2>{data.session.backlog > 0 ? "Today's session is done" : 'All caught up'}</h2>
          {data.session.backlog > 0 ? (
            <p>
              Good work. {Math.min(data.session.newPerDay, data.session.backlog)} new exercises come
              in tomorrow, starting with your biggest weaknesses. Want more each day? Change the
              daily number in <Link to="/settings">Settings</Link>.
            </p>
          ) : (
            <p>No exercises are due right now.</p>
          )}
          <p className="muted">
            {data.nextDueAt
              ? `Next review: ${formatDate(data.nextDueAt)}.`
              : 'Exercises are created from mistakes in your analysed games.'}{' '}
            {data.session.backlog === 0 && (
              <>
                <Link to="/games">Import or analyse games</Link> to get more.
              </>
            )}
          </p>
        </div>
      )}
      <LichessPractice />
    </section>
  );
}

type Outcome = { kind: 'solved'; alternative: boolean } | { kind: 'revealed' };

/** A move shown on the board while solving: the player's or the opponent's reply. */
interface Shown {
  uci: string;
  fen: string;
}

const RANK = ['biggest', 'second biggest', 'third biggest'];

function Exercise({ exercise, focusRank }: { exercise: ExerciseDto; focusRank: number }) {
  const qc = useQueryClient();
  const [started] = useState(() => Date.now());
  // Correct player moves so far, and every move on the board (player + replies).
  const [mine, setMine] = useState<string[]>([]);
  const [shown, setShown] = useState<Shown[]>([]);
  const [pending, setPending] = useState<Shown | null>(null);
  const [firstTry, setFirstTry] = useState<string | null>(null);
  const [retries, setRetries] = useState(0);
  const [hints, setHints] = useState(0);
  const [hint, setHint] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const attempt = useMutation({
    mutationFn: api.submitAttempt,
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['dashboard'] }),
  });
  const result = attempt.data;

  const currentFen = shown.at(-1)?.fen ?? exercise.fen;
  const solution = useMemo(
    () => (result ? replaySan(exercise.fen, result.solutionLine) : []),
    [result, exercise.fen],
  );

  const finish = (o: Outcome, first: string | null, tries: number) => {
    setOutcome(o);
    attempt.mutate({
      exerciseId: exercise.id,
      moveUci: first,
      timeMs: Date.now() - started,
      retries: tries,
      hints,
      revealed: o.kind === 'revealed',
    });
  };

  async function onMove(uci: string) {
    if (busy || outcome) return;
    const after = fenAfterUci(currentFen, uci);
    if (!after) return;
    const first = firstTry ?? uci;
    if (!firstTry) setFirstTry(uci);
    setPending({ uci, fen: after });
    setBusy(true);
    setError(null);
    try {
      const check = await api.puzzleCheck(exercise.id, [...mine, uci]);
      setHint(null);
      if (check.status === 'wrong') {
        setRetries((r) => r + 1);
        setMessage({ tone: 'bad', text: 'Not the move. Try again.' });
        await wait(550);
        setPending(null);
        return;
      }
      setPending(null);
      const played = [...shown, { uci, fen: after }];
      setMine((m) => [...m, uci]);
      if (check.status === 'solved') {
        setShown(played);
        setMessage(null);
        finish({ kind: 'solved', alternative: check.alternative }, first, retries);
        return;
      }
      setShown(played);
      setMessage({ tone: 'good', text: `Good. ${check.reply.san} is the reply. Keep going.` });
      await wait(450);
      const replyFen = fenAfterUci(after, check.reply.uci) ?? after;
      setShown([...played, { uci: check.reply.uci, fen: replyFen }]);
    } catch (e) {
      setPending(null);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function onHint() {
    const r = await api.puzzleHint(exercise.id, mine.length);
    setHints((h) => h + 1);
    setHint(r.square);
  }

  // Board: the solving position (with any move being checked), or the solution when stepping.
  let fen = pending?.fen ?? currentFen;
  let last: Shown | undefined = pending ?? shown.at(-1);
  if (result && step > 0 && solution[step - 1]) {
    const s = solution[step - 1]!;
    fen = s.fen;
    last = { uci: s.uci, fen: s.fen };
  }
  const lastMove: [string, string] | null = last
    ? [last.uci.slice(0, 2), last.uci.slice(2, 4)]
    : null;
  const yourTurn = fen.split(' ')[1] === (exercise.sideToMove === 'white' ? 'w' : 'b');

  return (
    <div className="training">
      <Board
        fen={fen}
        orientation={exercise.sideToMove}
        interactive={!outcome && !busy && yourTurn}
        lastMove={lastMove}
        hint={outcome ? null : hint}
        onMove={(u) => void onMove(u)}
      />
      <div>
        <div className="card">
          <p>
            <span className="chip">{categoryLabel(exercise.category)}</span>
            {exercise.seenBefore ? (
              <span className="chip">Review</span>
            ) : (
              <span className="chip">New</span>
            )}
            {focusRank >= 0 && focusRank < RANK.length && (
              <span className="chip focus-chip" title="From your recent analysed games">
                Your {RANK[focusRank]} weakness
              </span>
            )}
          </p>
          <h2>{exercise.prompt}</h2>
          <p className="muted">
            {exercise.sideToMove === 'white' ? 'White' : 'Black'} to move · from{' '}
            <Link to={`/games/${exercise.gameId}`}>{exercise.gameName}</Link>
          </p>
          {!outcome && (
            <>
              <div className="puzzle-progress" aria-label="Moves found">
                {Array.from({ length: exercise.movesToFind }, (_, i) => (
                  <span key={i} className={i < mine.length ? 'done' : ''} />
                ))}
                <span className="muted">
                  {exercise.movesToFind === 1
                    ? 'Find the move'
                    : `Find all ${exercise.movesToFind} moves of the sequence`}
                </span>
              </div>
              {message && (
                <p className={`puzzle-msg ${message.tone}`} role="status">
                  {message.text}
                </p>
              )}
              <div className="row">
                <button className="button secondary" onClick={() => void onHint()} disabled={busy}>
                  Hint
                </button>
                <button
                  className="button secondary"
                  onClick={() => finish({ kind: 'revealed' }, firstTry, retries)}
                  disabled={busy}
                >
                  Show solution
                </button>
              </div>
            </>
          )}
          {(error || attempt.isError) && <p className="error">{error ?? attempt.error?.message}</p>}
        </div>
        {result && outcome && (
          <Feedback
            fen={exercise.fen}
            orientation={exercise.sideToMove}
            result={result}
            outcome={outcome}
            helped={retries > 0 || hints > 0}
            step={step}
            setStep={setStep}
            onNext={() => void qc.invalidateQueries({ queryKey: ['training', 'next'] })}
          />
        )}
      </div>
    </div>
  );
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function feedbackTitle(outcome: Outcome, helped: boolean, grade: AttemptResponse['grade']) {
  if (outcome.kind === 'revealed') return 'Here is the solution.';
  if (helped) return 'Solved, with some help. It will come back tomorrow.';
  if (outcome.alternative || grade === 'acceptable') return 'Solved. Your move works too.';
  return 'Solved!';
}

function Feedback({
  fen,
  orientation,
  result,
  outcome,
  helped,
  step,
  setStep,
  onNext,
}: {
  fen: string;
  orientation: 'white' | 'black';
  result: AttemptResponse;
  outcome: Outcome;
  helped: boolean;
  step: number;
  setStep: (n: number) => void;
  onNext: () => void;
}) {
  const solved = outcome.kind === 'solved';
  return (
    <div className={`card feedback-${solved && !helped ? 'best' : 'incorrect'}`} role="status">
      <h2>{feedbackTitle(outcome, helped, result.grade)}</h2>
      <p>
        Best was <strong>{result.bestSan}</strong>
        {result.acceptableSan.length > 0 && <> (also fine: {result.acceptableSan.join(', ')})</>}.
        {result.gameMoveSan && <> In the game you played {result.gameMoveSan}.</>}
      </p>
      <p>{result.explanation}</p>
      <p className="line">
        <button className={step === 0 ? 'active' : ''} onClick={() => setStep(0)}>
          start
        </button>
        {result.solutionLine.map((san, i) => (
          <button key={i} className={step === i + 1 ? 'active' : ''} onClick={() => setStep(i + 1)}>
            {san}
          </button>
        ))}{' '}
        <PlayLineButton
          label="Play line"
          line={{
            fen,
            san: result.solutionLine,
            title: `Solution: ${result.bestSan}`,
            orientation,
          }}
        />
      </p>
      <div className="row">
        <button className="button" onClick={onNext} autoFocus>
          Next exercise
        </button>
        <span className="muted">
          Next review in {result.intervalDays} day{result.intervalDays === 1 ? '' : 's'}.
        </span>
      </div>
    </div>
  );
}
