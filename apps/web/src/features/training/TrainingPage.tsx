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
      <h1>
        Training <span className="muted">· {data.dueCount} due</span>
      </h1>
      {data.exercise ? (
        // Keyed by exercise so each one starts with fresh state and timer.
        <Exercise key={data.exercise.id} exercise={data.exercise} />
      ) : (
        <div className="card empty">
          <div className="empty-icon">
            <Icon name="check" size={28} />
          </div>
          <h2>All caught up</h2>
          <p>No exercises are due right now.</p>
          <p className="muted">
            {data.nextDueAt
              ? `Next review: ${formatDate(data.nextDueAt)}.`
              : 'Exercises are created from mistakes in your analysed games.'}{' '}
            <Link to="/games">Import or analyse games</Link> to get more.
          </p>
        </div>
      )}
    </section>
  );
}

function Exercise({ exercise }: { exercise: ExerciseDto }) {
  const qc = useQueryClient();
  const [started] = useState(() => Date.now());
  const [played, setPlayed] = useState<{ uci: string; fen: string } | null>(null);
  const [step, setStep] = useState(0);
  const attempt = useMutation({
    mutationFn: api.submitAttempt,
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['dashboard'] }),
  });
  const result = attempt.data;

  const solution = useMemo(
    () => (result ? replaySan(exercise.fen, result.solutionLine) : []),
    [result, exercise.fen],
  );

  function onMove(uci: string) {
    if (attempt.isPending || result) return;
    const after = fenAfterUci(exercise.fen, uci);
    setPlayed({ uci, fen: after ?? exercise.fen });
    attempt.mutate({ exerciseId: exercise.id, moveUci: uci, timeMs: Date.now() - started });
  }

  // Board shows: the puzzle, then the player's move, then (when stepping) the solution line.
  let fen = exercise.fen;
  let lastMove: [string, string] | null = null;
  if (result && step > 0 && solution[step - 1]) {
    const s = solution[step - 1]!;
    fen = s.fen;
    lastMove = [s.uci.slice(0, 2), s.uci.slice(2, 4)];
  } else if (played) {
    fen = played.fen;
    lastMove = [played.uci.slice(0, 2), played.uci.slice(2, 4)];
  }

  return (
    <div className="training">
      <Board
        fen={fen}
        orientation={exercise.sideToMove}
        interactive={!played && !attempt.isPending}
        lastMove={lastMove}
        onMove={onMove}
      />
      <div>
        <div className="card">
          <p>
            <span className="chip">{categoryLabel(exercise.category)}</span>
            {exercise.seenBefore && <span className="chip">Review</span>}
          </p>
          <h2>{exercise.prompt}</h2>
          <p className="muted">
            {exercise.sideToMove === 'white' ? 'White' : 'Black'} to move · from your game vs{' '}
            <Link to={`/games/${exercise.gameId}`}>{exercise.opponent}</Link>
            {exercise.playedAt ? ` (${formatDate(exercise.playedAt)})` : ''}
          </p>
          {attempt.isError && (
            <p className="error">
              {attempt.error.message}{' '}
              <button
                className="button secondary"
                onClick={() => {
                  attempt.reset();
                  setPlayed(null);
                }}
              >
                Try again
              </button>
            </p>
          )}
        </div>
        {result && (
          <Feedback
            fen={exercise.fen}
            orientation={exercise.sideToMove}
            result={result}
            step={step}
            setStep={setStep}
            onNext={() => void qc.invalidateQueries({ queryKey: ['training', 'next'] })}
          />
        )}
      </div>
    </div>
  );
}

const GRADE_TITLE = {
  best: 'Correct, that was the best move.',
  acceptable: 'Good move, that works too.',
  incorrect: 'Not quite.',
} as const;

function Feedback({
  fen,
  orientation,
  result,
  step,
  setStep,
  onNext,
}: {
  fen: string;
  orientation: 'white' | 'black';
  result: AttemptResponse;
  step: number;
  setStep: (n: number) => void;
  onNext: () => void;
}) {
  return (
    <div className={`card feedback-${result.grade}`} role="status">
      <h2>{GRADE_TITLE[result.grade]}</h2>
      <p>
        You played <strong>{result.playedSan}</strong>.{' '}
        {result.grade !== 'best' && (
          <>
            Best was <strong>{result.bestSan}</strong>
            {result.acceptableSan.length > 0 && (
              <> (also fine: {result.acceptableSan.join(', ')})</>
            )}
            .
          </>
        )}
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
