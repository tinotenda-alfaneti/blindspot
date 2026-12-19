import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { fenAfterUci, replaySan } from '@blindspot/chess-domain';
import type {
  AttemptResponse,
  ExchangeDto,
  ExerciseDto,
  ExerciseListItem,
  PuzzleHintResponse,
} from '@blindspot/api-contracts';
import { Icon } from '../../components/Icon';
import { PlayLineButton } from '../../components/LinePlayer';
import { Board } from '../../components/Board';
import { api } from '../../lib/api';
import { useDismiss } from '../../lib/useDismiss';
import { formatDate } from '../../lib/format';
import { categoryLabel } from '../../lib/labels';

export function TrainingPage() {
  const [params, setParams] = useSearchParams();
  const openId = params.get('exercise');
  const view = openId || params.get('view') === 'all' ? 'all' : 'today';
  const showList = () => setParams({ view: 'all' });

  return (
    <section>
      <div className="page-head">
        <h1>Training</h1>
        <div className="segmented" role="tablist" aria-label="Training">
          <button
            role="tab"
            aria-selected={view === 'today'}
            className={view === 'today' ? 'active' : ''}
            onClick={() => setParams({})}
          >
            Today
          </button>
          <button
            role="tab"
            aria-selected={view === 'all'}
            className={view === 'all' ? 'active' : ''}
            onClick={showList}
          >
            All exercises
          </button>
        </div>
      </div>
      {openId ? (
        <ChosenExercise id={openId} onBack={showList} />
      ) : view === 'all' ? (
        <ExerciseList onOpen={(id) => setParams({ exercise: id })} />
      ) : (
        <TodaySession />
      )}
    </section>
  );
}

/** Today's session: due reviews first, then today's new exercises. */
function TodaySession() {
  const { data, isPending, isError, error } = useQuery({
    queryKey: ['training', 'next'],
    queryFn: api.trainingNext,
    refetchOnWindowFocus: false,
  });

  if (isPending) return <p className="muted">Loading…</p>;
  if (isError) return <p className="error">{error.message}</p>;

  return data.exercise ? (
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
          Good work. {Math.min(data.session.newPerDay, data.session.backlog)} new exercises come in
          tomorrow, starting with your biggest weaknesses. Want more each day? Change the daily
          number in <Link to="/settings">Settings</Link>.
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
  );
}

/** One exercise picked from the list, practised now; Next goes back to the list. */
function ChosenExercise({ id, onBack }: { id: string; onBack: () => void }) {
  const { data, isPending, isError, error } = useQuery({
    queryKey: ['training', 'exercise', id],
    queryFn: () => api.trainingExercise(id),
    refetchOnWindowFocus: false,
  });
  if (isPending) return <p className="muted">Loading…</p>;
  if (isError) return <p className="error">{error.message}</p>;
  return (
    <>
      <p className="back-link">
        <button className="link-button" onClick={onBack}>
          ← All exercises
        </button>
      </p>
      <Exercise key={data.id} exercise={data} focusRank={-1} onNext={onBack} />
    </>
  );
}

/** The type filter: a small menu like Load games, scrollable when there are many types. */
function TypeFilter({
  types,
  counts,
  value,
  onChange,
}: {
  types: string[];
  /** Category of every exercise, to show how many each type has. */
  counts: string[];
  value: string;
  onChange: (t: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, box);
  const options: [string, string, number][] = [
    ['', 'All types', counts.length],
    ...types.map((t): [string, string, number] => [
      t,
      categoryLabel(t),
      counts.filter((c) => c === t).length,
    ]),
  ];
  return (
    <div className="popover-anchor" ref={box}>
      <button
        className="button secondary type-filter"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {value ? categoryLabel(value) : 'All types'} <Icon name="chevron" size={14} />
      </button>
      {open && (
        <div className="popover card menu type-menu" role="menu" aria-label="Exercise type">
          {options.map(([t, label, n]) => (
            <button
              key={t || 'all'}
              role="menuitemradio"
              aria-checked={value === t}
              className={value === t ? 'menu-item active' : 'menu-item'}
              onClick={() => {
                onChange(t);
                setOpen(false);
              }}
            >
              <span>{label}</span>
              <span className="muted">{n}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** "New", "Due today" or the next review date. */
function nextLabel(e: ExerciseListItem, now: number): { text: string; tone: string } {
  if (e.attempts === 0) return { text: 'New', tone: 'new' };
  if (new Date(e.dueAt).getTime() <= now) return { text: 'Due today', tone: 'due' };
  return { text: `Next ${formatDate(e.dueAt)}`, tone: 'later' };
}

/** Every exercise in training, newest game first, filterable by type. */
function ExerciseList({ onOpen }: { onOpen: (id: string) => void }) {
  const { data, isPending, isError, error } = useQuery({
    queryKey: ['training', 'exercises'],
    queryFn: api.trainingExercises,
  });
  const [type, setType] = useState('');
  const [now] = useState(() => Date.now());
  if (isPending) return <p className="muted">Loading…</p>;
  if (isError) return <p className="error">{error.message}</p>;

  const types = [...new Set(data.exercises.map((e) => e.category))].sort((a, b) =>
    categoryLabel(a).localeCompare(categoryLabel(b)),
  );
  const shown = type ? data.exercises.filter((e) => e.category === type) : data.exercises;

  return (
    <div className="card">
      <div className="card-head">
        <h2>
          All exercises <span className="muted">({shown.length})</span>
        </h2>
        {types.length > 1 && (
          <TypeFilter
            types={types}
            counts={data.exercises.map((e) => e.category)}
            value={type}
            onChange={setType}
          />
        )}
      </div>
      {shown.length === 0 ? (
        <p className="muted">
          No exercises yet. They are made from mistakes in your analysed games.
        </p>
      ) : (
        <ul className="exercise-list">
          {shown.map((e) => {
            const next = nextLabel(e, now);
            return (
              <li key={e.id}>
                <button className="exercise-row" onClick={() => onOpen(e.id)}>
                  <span className="ex-game">
                    <strong>{e.gameName}</strong>
                    <span className="muted small">
                      Move {e.moveNumber},{' '}
                      {e.kind === 'threat' ? 'their threat' : `${colorName(e.sideToMove)} to move`}
                    </span>
                  </span>
                  <span className="ex-type">
                    {e.noted && (
                      <span className="chip focus-chip" title="You commented on this position">
                        Your note
                      </span>
                    )}
                    <span className="chip">{categoryLabel(e.category)}</span>
                    {e.tactic && <span className="chip tactic-chip">{e.tactic}</span>}
                  </span>
                  <span className="ex-record">
                    {e.attempts === 0 ? (
                      <span className="muted">Not tried</span>
                    ) : (
                      <>
                        {e.correct}/{e.attempts} solved
                        {e.lastGrade && (
                          <span
                            className={`last-grade ${e.lastGrade === 'incorrect' ? 'bad' : 'good'}`}
                            title="Last attempt"
                          >
                            {e.lastGrade === 'incorrect' ? ' · last missed' : ' · last solved'}
                          </span>
                        )}
                      </>
                    )}
                  </span>
                  <span className={`ex-next ${next.tone}`}>{next.text}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

type Outcome = { kind: 'solved'; alternative: boolean } | { kind: 'revealed' };

/** A move shown on the board while solving: the player's or the opponent's reply. */
interface Shown {
  uci: string;
  fen: string;
}

const RANK = ['biggest', 'second biggest', 'third biggest'];

function Exercise({
  exercise,
  focusRank,
  onNext,
}: {
  exercise: ExerciseDto;
  focusRank: number;
  /** After the feedback: by default the next exercise of today's session. */
  onNext?: () => void;
}) {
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
  // Hints come in steps for each move to find: 1 the CCTV scan, 2 the piece, 3 the move.
  const [hintLevel, setHintLevel] = useState(0);
  const [scan, setScan] = useState<PuzzleHintResponse['scan']>(null);
  const [hintSan, setHintSan] = useState<string | null>(null);
  const clearHints = () => {
    setHint(null);
    setHintLevel(0);
    setScan(null);
    setHintSan(null);
  };
  const [message, setMessage] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Stepping through the solution: null = where you finished, 0 = the puzzle position.
  const [step, setStep] = useState<number | null>(null);
  const attempt = useMutation({
    mutationFn: api.submitAttempt,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      void qc.invalidateQueries({ queryKey: ['training', 'exercises'] });
      // A chosen exercise is rescheduled too, so today's session may change. (In the session
      // itself, Next refreshes it: refreshing now would replace the feedback.)
      if (onNext) void qc.invalidateQueries({ queryKey: ['training', 'next'] });
    },
  });
  const result = attempt.data;
  const root = useFitBoard();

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
      // A wrong move keeps the hints given so far; a correct one moves on to a new step.
      if (check.status === 'wrong') {
        setRetries((r) => r + 1);
        setMessage({ tone: 'bad', text: 'Not the move. Try again.' });
        await wait(550);
        setPending(null);
        return;
      }
      setPending(null);
      clearHints();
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
    const level = Math.min(3, hintLevel + 1);
    const r = await api.puzzleHint(exercise.id, mine.length, level);
    setHints((h) => h + 1);
    setHintLevel(level);
    if (r.scan) setScan(r.scan);
    setHint(r.square);
    setHintSan(r.san);
  }

  // Board: the solving position (with any move being checked), or the solution when stepping.
  let fen = pending?.fen ?? currentFen;
  let last: Shown | undefined = pending ?? shown.at(-1);
  if (result && step === 0) {
    fen = exercise.fen;
    last = undefined;
  } else if (result && step !== null && solution[step - 1]) {
    const s = solution[step - 1]!;
    fen = s.fen;
    last = { uci: s.uci, fen: s.fen };
  }
  const lastMove: [string, string] | null = last
    ? [last.uci.slice(0, 2), last.uci.slice(2, 4)]
    : null;
  const yourTurn = fen.split(' ')[1] === (exercise.sideToMove === 'white' ? 'w' : 'b');
  // In a threat exercise the player moves for the opponent, but the board stays on their side.
  const threat = exercise.kind === 'threat';
  const playerSide = threat ? other(exercise.sideToMove) : exercise.sideToMove;

  return (
    <div className="exercise" ref={root}>
      <div className="exercise-head">
        {/* Neutral on purpose: no hint of what kind of problem it is, as in a real game.
            The mistake type is shown in the feedback afterwards. */}
        <p className="chips">
          <span className="chip">{exercise.seenBefore ? 'Review' : 'New'}</span>
        </p>
        {threat ? (
          <h2>
            Before your move: what does {colorName(exercise.sideToMove)} threaten? Play their move.
          </h2>
        ) : (
          <h2>{colorName(exercise.sideToMove)} to move. What would you play?</h2>
        )}
        <p className="muted">
          From <Link to={`/games/${exercise.gameId}`}>{exercise.gameName}</Link>
        </p>
        {!outcome && (
          <div className="row">
            <button
              className="button secondary"
              onClick={() => void onHint()}
              disabled={busy || hintLevel >= 3}
            >
              {HINT_LABELS[hintLevel] ?? 'Hint'}
            </button>
            <button
              className="button secondary"
              onClick={() => finish({ kind: 'revealed' }, firstTry, retries)}
              disabled={busy}
            >
              Show solution
            </button>
            {message && (
              <span className={`puzzle-msg ${message.tone}`} role="status">
                {message.text}
              </span>
            )}
          </div>
        )}
        {!outcome && scan && (
          <div className="cctv-hint" role="note" aria-label="CCTV scan">
            <ul className="plain">
              {scan.map((l) => (
                <li key={l.letter}>
                  <strong>{l.letter}:</strong> {l.text}
                </li>
              ))}
            </ul>
            {hintSan && (
              <p>
                The move: <strong>{hintSan}</strong>
              </p>
            )}
          </div>
        )}
        {!outcome && !scan && hintSan && (
          <p className="cctv-hint">
            The move: <strong>{hintSan}</strong>
          </p>
        )}
        {(error || attempt.isError) && <p className="error">{error ?? attempt.error?.message}</p>}
      </div>
      <Board
        fen={fen}
        orientation={playerSide}
        interactive={!outcome && !busy && yourTurn}
        lastMove={lastMove}
        hint={outcome ? null : hint}
        onMove={(u) => void onMove(u)}
      />
      {result && outcome && (
        <Feedback
          category={exercise.category}
          threat={threat}
          focusRank={focusRank}
          fen={exercise.fen}
          orientation={playerSide}
          result={result}
          outcome={outcome}
          helped={retries > 0 || hints > 0}
          step={step}
          setStep={setStep}
          onNext={onNext ?? (() => void qc.invalidateQueries({ queryKey: ['training', 'next'] }))}
          nextText={onNext ? 'Back to the list' : 'Next exercise'}
        />
      )}
    </div>
  );
}

/** The hint button names the next step: the scan, then the piece, then the move. */
const HINT_LABELS = ['Hint: scan', 'Hint: piece', 'Hint: move'];

/** Smallest board worth showing; below this the page scrolls instead. */
const MIN_BOARD = 240;

/**
 * Size the board (--board on the exercise) to the space left in the window below everything
 * above it: the tabs, the question and any hint. Re-measures when that content or the window
 * changes size, so a long hint on a small phone shrinks the board instead of pushing it off
 * screen.
 */
function useFitBoard() {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = root.current;
    const head = el?.querySelector<HTMLElement>('.exercise-head');
    const board = el?.querySelector<HTMLElement>('.board-wrap');
    if (!el || !head || !board) return;
    const fit = () => {
      // The visible height: on phones this leaves out the browser's address bar.
      const height = window.visualViewport?.height ?? window.innerHeight;
      const top = board.getBoundingClientRect().top + window.scrollY;
      const room = Math.floor(height - top - 16);
      const size = Math.max(MIN_BOARD, Math.min(600, el.clientWidth, room));
      el.style.setProperty('--board', `${size}px`);
    };
    fit();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
    ro?.observe(head);
    ro?.observe(el);
    window.addEventListener('resize', fit);
    window.visualViewport?.addEventListener('resize', fit);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', fit);
      window.visualViewport?.removeEventListener('resize', fit);
    };
  }, []);
  return root;
}

const colorName = (s: 'white' | 'black') => (s === 'white' ? 'White' : 'Black');
const other = (s: 'white' | 'black') => (s === 'white' ? 'black' : 'white');

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function feedbackTitle(outcome: Outcome, helped: boolean, grade: AttemptResponse['grade']) {
  if (outcome.kind === 'revealed') return 'Here is the solution.';
  if (helped) return 'Solved, with some help. It will come back tomorrow.';
  if (outcome.alternative || grade === 'acceptable') return 'Solved. Your move works too.';
  return 'Solved!';
}

function Feedback({
  category,
  threat,
  focusRank,
  fen,
  orientation,
  result,
  outcome,
  helped,
  step,
  setStep,
  onNext,
  nextText,
}: {
  category: string;
  threat: boolean;
  focusRank: number;
  fen: string;
  orientation: 'white' | 'black';
  result: AttemptResponse;
  outcome: Outcome;
  helped: boolean;
  step: number | null;
  setStep: (n: number) => void;
  onNext: () => void;
  nextText: string;
}) {
  const solved = outcome.kind === 'solved';
  return (
    <div className={`card feedback-${solved && !helped ? 'best' : 'incorrect'}`} role="status">
      <h2>{feedbackTitle(outcome, helped, result.grade)}</h2>
      <p className="chips">
        <span className="chip">{categoryLabel(category)}</span>
        {result.tactic && (
          <span className="chip tactic-chip" title="The tactic in this position">
            {result.tactic}
          </span>
        )}
        {focusRank >= 0 && focusRank < RANK.length && (
          <span className="chip focus-chip" title="From your recent analysed games">
            Your {RANK[focusRank]} weakness
          </span>
        )}
      </p>
      {result.yourMove && result.yourMove.kind !== 'best' && (
        <p className={`verdict verdict-${result.yourMove.kind}`}>
          <strong>Your move.</strong> {result.yourMove.text}
        </p>
      )}
      {threat ? (
        <p>
          Their threat: <strong>{result.bestSan}</strong>
          {result.acceptableSan.length > 0 && (
            <> (they also had: {result.acceptableSan.join(', ')})</>
          )}
          .
        </p>
      ) : (
        <p>
          Best was <strong>{result.bestSan}</strong>
          {result.acceptableSan.length > 0 && <> (also fine: {result.acceptableSan.join(', ')})</>}.
          {result.gameMoveSan && <> In the game you played {result.gameMoveSan}.</>}
        </p>
      )}
      <p>{result.explanation}</p>
      {result.yourNote && (
        <blockquote className="your-note">
          <strong>Your note:</strong> {result.yourNote}
        </blockquote>
      )}
      <ExchangeCounts result={result} threat={threat} />
      <p className="line">
        <button
          className={step === 0 ? 'active reset' : 'reset'}
          onClick={() => setStep(0)}
          aria-label="Back to the puzzle position"
          title="Back to the puzzle position"
        >
          <Icon name="reload" size={14} />
        </button>
        {result.solutionLine.map((san, i) => (
          <button key={i} className={step === i + 1 ? 'active' : ''} onClick={() => setStep(i + 1)}>
            {san}
          </button>
        ))}{' '}
        <PlayLineButton
          label="Play"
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
          {nextText}
        </button>
        <span className="muted">
          Next review in {result.intervalDays} day{result.intervalDays === 1 ? '' : 's'}.
        </span>
      </div>
    </div>
  );
}

/** The exchange counts that decide the position: attackers and defenders, square by square. */
function ExchangeCounts({ result, threat }: { result: AttemptResponse; threat: boolean }) {
  const rows: { label: string; c: ExchangeDto }[] = [];
  const { game, best } = result.exchanges;
  if (game)
    rows.push({ label: `In the game, after ${result.gameMoveSan ?? 'your move'}`, c: game });
  const slip = result.yourMove?.exchange;
  // A slip that repeats the game move is the same count as the game row.
  if (slip && !(game && game.square === slip.square))
    rows.push({ label: `After your ${result.yourMove!.san}`, c: slip });
  if (best) {
    const before = best.capture ?? result.bestSan;
    rows.push({
      label: threat ? `Their threat, ${before}` : `Best line, before ${before}`,
      c: best,
    });
  }
  if (rows.length === 0) return null;
  return (
    <div className="exchanges">
      <h3>Count it</h3>
      <ul className="plain">
        {rows.map(({ label, c }) => (
          <li key={label} className={`exchange-${c.side}`}>
            <span className="muted">{label}:</span> {c.text}
          </li>
        ))}
      </ul>
    </div>
  );
}
