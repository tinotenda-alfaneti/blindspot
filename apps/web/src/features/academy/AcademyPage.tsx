import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { fenAfterUci, positionFromFen } from '@chesslab/chess-domain';
import type { CheckResponse, LessonDto, Section, TaskDto } from '@chesslab/api-contracts';
import { PlayLineButton } from '../../components/LinePlayer';
import { Board } from '../../components/Board';
import { api } from '../../lib/api';

const TOPIC: Record<string, string> = {
  opening: 'Opening',
  tactics: 'Tactics',
  checkmate: 'Checkmate',
  endgame: 'Endgame',
  strategy: 'Strategy',
  calculation: 'Calculation',
};

export function AcademyPage() {
  const { data, isPending, isError, error } = useQuery({
    queryKey: ['academy'],
    queryFn: api.lessons,
  });
  if (isPending) return <p className="muted">Loading…</p>;
  if (isError) return <p className="error">{error.message}</p>;
  return (
    <section>
      <h1>Academy</h1>
      <p className="muted">
        Short lessons on the ideas that decide club games. Each ends with a mastery check: pass it
        first time to complete the lesson.
      </p>
      {data.lessons.length === 0 && <p className="muted">No lessons found.</p>}
      <div className="lesson-list">
        {data.lessons.map((l) => (
          <Link key={l.id} to={`/academy/${l.id}`} className="card lesson-card">
            <span className="muted">
              {TOPIC[l.topic] ?? l.topic} · {l.level}
            </span>
            <strong>{l.title}</strong>
            <span>{l.objective}</span>
            <span className="muted">
              {l.progress?.completedAt
                ? '✓ Mastered'
                : l.progress
                  ? `Mastery ${l.progress.masteryCorrect}/${l.progress.masteryTotal}`
                  : `${l.exercises} exercises · ${l.mastery} mastery questions`}
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

export function LessonPage() {
  const { id = '' } = useParams();
  const { data, isPending, isError, error } = useQuery({
    queryKey: ['academy', id],
    queryFn: () => api.lesson(id),
  });
  if (isPending) return <p className="muted">Loading…</p>;
  if (isError) return <p className="error">{error.message}</p>;
  return <Lesson key={`${data.id}-${data.version}`} lesson={data} />;
}

type Outcome = 'solved' | 'wrong';

function Lesson({ lesson }: { lesson: LessonDto }) {
  const qc = useQueryClient();
  const [exercises, setExercises] = useState<Record<number, Outcome>>({});
  const [mastery, setMastery] = useState<Record<number, Outcome>>({});
  const save = useMutation({
    mutationFn: () =>
      api.saveLessonProgress(lesson.id, {
        exercisesDone: Object.values(exercises).filter((o) => o === 'solved').length,
        masteryCorrect: Object.values(mastery).filter((o) => o === 'solved').length,
        masteryTotal: lesson.mastery.length,
      }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['academy'] }),
  });
  const masteryDone = Object.keys(mastery).length === lesson.mastery.length;
  const masteryCorrect = Object.values(mastery).filter((o) => o === 'solved').length;
  const illustration = useMemo(() => positionFromFen(lesson.illustration.fen).turn, [lesson]);

  return (
    <section>
      <p>
        <Link to="/academy">← Academy</Link>
      </p>
      <h1>{lesson.title}</h1>
      <p>
        <strong>Goal:</strong> {lesson.objective}
      </p>
      <div className="training">
        <div>
          <Board fen={lesson.illustration.fen} orientation={illustration} />
          <p className="muted">{lesson.illustration.caption}</p>
        </div>
        <div className="card">
          {lesson.explanation.map((p) => (
            <p key={p}>{p}</p>
          ))}
          <h3>Common mistakes</h3>
          <ul>
            {lesson.commonMistakes.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      </div>

      <h2>Practice</h2>
      {lesson.exercises.map((t, i) => (
        <Task
          key={`e${i}`}
          lessonId={lesson.id}
          section="exercises"
          index={i}
          task={t}
          retry
          onFinish={(o) => setExercises((r) => (i in r ? r : { ...r, [i]: o }))}
        />
      ))}

      <h2>Mastery check</h2>
      <p className="muted">One try per question. Get them all right to master the lesson.</p>
      {lesson.mastery.map((t, i) => (
        <Task
          key={`m${i}`}
          lessonId={lesson.id}
          section="mastery"
          index={i}
          task={t}
          onFinish={(o) => setMastery((r) => (i in r ? r : { ...r, [i]: o }))}
        />
      ))}
      <div className="card" role="status">
        {masteryDone ? (
          <>
            <p>
              <strong>
                {masteryCorrect === lesson.mastery.length
                  ? '✓ Lesson mastered.'
                  : `${masteryCorrect} of ${lesson.mastery.length} right. Review the lesson and try again later.`}
              </strong>
            </p>
            {!save.isSuccess && (
              <button className="button" disabled={save.isPending} onClick={() => save.mutate()}>
                Save result
              </button>
            )}
            {save.isSuccess && <p className="muted">Saved.</p>}
            {save.isError && <p className="error">{save.error.message}</p>}
          </>
        ) : (
          <p className="muted">
            {lesson.progress?.completedAt
              ? 'You have mastered this lesson before.'
              : 'Answer every mastery question to finish the lesson.'}
          </p>
        )}
      </div>
    </section>
  );
}

const GOAL: Record<TaskDto['goal'], string> = {
  mate: 'Checkmate',
  win_material: 'Win material',
  best: 'Find a good move',
};

function Task(props: {
  lessonId: string;
  section: Section;
  index: number;
  task: TaskDto;
  retry?: boolean;
  onFinish: (o: Outcome) => void;
}) {
  const { task } = props;
  const side = useMemo(() => positionFromFen(task.fen).turn, [task.fen]);
  const [moves, setMoves] = useState<string[]>([]);
  const [fen, setFen] = useState(task.fen);
  const [last, setLast] = useState<[string, string] | null>(null);
  const [result, setResult] = useState<CheckResponse | null>(null);
  const [wrong, setWrong] = useState(false);
  const [missed, setMissed] = useState(false);
  const check = useMutation({
    mutationFn: (req: { moves: string[]; reveal: boolean }) =>
      api.checkTask(props.lessonId, { section: props.section, index: props.index, ...req }),
  });

  function onMove(uci: string) {
    const before = { fen, last };
    const next = [...moves, uci];
    const afterMine = fenAfterUci(fen, uci) ?? fen;
    setFen(afterMine);
    setLast([uci.slice(0, 2), uci.slice(2, 4)]);
    setWrong(false);
    check.mutate(
      { moves: next, reveal: false },
      {
        onSuccess: (r) => {
          if (r.status === 'continue' && r.reply) {
            setMoves(next);
            setFen(fenAfterUci(afterMine, r.reply.uci) ?? afterMine);
            setLast([r.reply.uci.slice(0, 2), r.reply.uci.slice(2, 4)]);
          } else if (r.status === 'wrong') {
            // The first try is what counts; then take the move back and let them think again.
            if (!missed) props.onFinish('wrong');
            setMissed(true);
            setWrong(true);
            setTimeout(() => {
              setFen(before.fen);
              setLast(before.last);
            }, 500);
          } else {
            setResult(r);
            if (!missed) props.onFinish('solved');
          }
        },
        onError: () => {
          setFen(before.fen);
          setLast(before.last);
        },
      },
    );
  }

  function reveal() {
    check.mutate(
      { moves, reveal: true },
      {
        onSuccess: (r) => {
          setResult(r);
          if (!missed) props.onFinish('wrong');
          setMissed(true);
        },
      },
    );
  }

  function reset() {
    setMoves([]);
    setFen(task.fen);
    setLast(null);
    setResult(null);
    setWrong(false);
  }

  return (
    <div className="training task">
      <Board
        fen={fen}
        orientation={side}
        lastMove={last}
        interactive={!result && !check.isPending}
        onMove={onMove}
      />
      <div className="card">
        <p className="muted">
          {GOAL[task.goal]}
          {task.moves > 1 ? ` · ${task.moves} moves` : ''}
        </p>
        <p>{task.prompt}</p>
        {!result && (
          <>
            {wrong && (
              <p className="puzzle-msg bad" role="status">
                Not the move. Try again.
              </p>
            )}
            {moves.length > 0 && !wrong && (
              <p className="puzzle-msg good" role="status">
                Good. Keep going.
              </p>
            )}
            <div className="row">
              <button className="button secondary" onClick={reveal} disabled={check.isPending}>
                Show solution
              </button>
            </div>
          </>
        )}
        {result && (
          <div role="status">
            <p>
              <strong>
                {result.status === 'solved'
                  ? missed
                    ? '✓ Solved on a later try'
                    : '✓ Correct'
                  : 'Here is the solution'}
              </strong>
            </p>
            {result.solutionSan && (
              <p>
                Solution: {result.solutionSan.join(' ')}{' '}
                <PlayLineButton
                  label="Play line"
                  line={{
                    fen: task.fen,
                    san: result.solutionSan,
                    title: task.prompt,
                    orientation: side,
                  }}
                />
              </p>
            )}
            {result.explanation && <p className="muted">{result.explanation}</p>}
            {props.retry && result.status === 'revealed' && (
              <button className="button secondary" onClick={reset}>
                Try it yourself
              </button>
            )}
          </div>
        )}
        {check.isError && <p className="error">{check.error.message}</p>}
      </div>
    </div>
  );
}
