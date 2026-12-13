import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import {
  fenAfterUci,
  positionFromFen,
  positionKey,
  REPERTOIRE_START_FEN,
} from '@chesslab/chess-domain';
import type { Color, DrillAttemptResponse, RepertoireMoveDto } from '@chesslab/api-contracts';
import { Board } from '../../components/Board';
import { api } from '../../lib/api';
import { formatDate } from '../../lib/format';

type Tab = 'build' | 'drill' | 'games';
const keyOf = (fen: string) => positionKey(positionFromFen(fen));
const squares = (uci: string): [string, string] => [uci.slice(0, 2), uci.slice(2, 4)];

export function RepertoirePage() {
  const [color, setColor] = useState<Color>('white');
  const [tab, setTab] = useState<Tab>('build');
  return (
    <section>
      <h1>Opening repertoire</h1>
      <div className="row tabs" role="tablist" aria-label="Repertoire views">
        {(['white', 'black'] as const).map((c) => (
          <button
            key={c}
            role="tab"
            aria-selected={color === c}
            className={`button ${color === c ? '' : 'secondary'}`}
            onClick={() => setColor(c)}
          >
            As {c === 'white' ? 'White' : 'Black'}
          </button>
        ))}
        <span className="muted">·</span>
        {(
          [
            ['build', 'Build'],
            ['drill', 'Drill'],
            ['games', 'Your games'],
          ] as const
        ).map(([t, label]) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            className={`button ${tab === t ? '' : 'secondary'}`}
            onClick={() => setTab(t)}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'build' && <Build key={color} color={color} />}
      {tab === 'drill' && <Drill key={color} color={color} />}
      {tab === 'games' && <GamesVsRepertoire key={color} color={color} />}
    </section>
  );
}

/** Explore and extend the repertoire on the board. Playing a new move adds it. */
function Build({ color }: { color: Color }) {
  const qc = useQueryClient();
  const { data, isError, error } = useQuery({
    queryKey: ['repertoire', color],
    queryFn: () => api.repertoire(color),
  });
  const [path, setPath] = useState<RepertoireMoveDto[]>([]);
  const fen = path.at(-1)?.fenAfter ?? REPERTOIRE_START_FEN;
  const here = useMemo(() => keyOf(fen), [fen]);
  const moves = data?.moves ?? [];
  const children = moves.filter((m) => m.parentKey === here);
  const lastMove = useMemo(() => {
    const last = path.at(-1);
    return last ? squares(last.uci) : null;
  }, [path]);

  const refresh = () => qc.invalidateQueries({ queryKey: ['repertoire', color] });
  const add = useMutation({
    mutationFn: api.addRepertoireMove,
    onSuccess: (m) => {
      setPath((p) => [...p, m]);
      void refresh();
    },
  });
  const remove = useMutation({
    mutationFn: api.deleteRepertoireMove,
    onSuccess: () => void refresh(),
  });

  function onMove(uci: string) {
    const existing = children.find((m) => m.uci === uci);
    if (existing) setPath((p) => [...p, existing]);
    else add.mutate({ color, fenBefore: fen, uci });
  }

  const ownTurn = positionFromFen(fen).turn === color;
  return (
    <>
      <div className="training">
        <div>
          <Board
            fen={fen}
            orientation={color}
            interactive={!add.isPending}
            lastMove={lastMove}
            onMove={onMove}
          />
          <div className="row">
            <button
              className="button secondary"
              disabled={!path.length}
              onClick={() => setPath([])}
            >
              Start
            </button>
            <button
              className="button secondary"
              disabled={!path.length}
              onClick={() => setPath((p) => p.slice(0, -1))}
            >
              Back
            </button>
          </div>
        </div>
        <div className="card">
          <p className="muted" aria-label="Current line">
            {path.length ? path.map((m) => m.san).join(' ') : 'Start position'}
          </p>
          {isError && <p className="error">{error.message}</p>}
          <h2>{ownTurn ? 'Your move here' : 'Their replies you have prepared for'}</h2>
          {children.length === 0 ? (
            <p className="muted">
              Nothing prepared yet. Play a move on the board to add it
              {ownTurn ? ', then note why you play it.' : '.'}
            </p>
          ) : (
            <ul className="rep-moves">
              {children.map((m) => (
                <li key={m.id}>
                  <button className="link" onClick={() => setPath((p) => [...p, m])}>
                    <strong>{m.san}</strong>
                  </button>
                  <CommentEditor move={m} onSaved={() => void refresh()} />
                  <button
                    className="link"
                    aria-label={`Delete ${m.san} and its continuations`}
                    onClick={() => remove.mutate(m.id)}
                  >
                    Delete
                  </button>
                </li>
              ))}
            </ul>
          )}
          {add.isError && <p className="error">{add.error.message}</p>}
          {remove.isError && <p className="error">{remove.error.message}</p>}
        </div>
      </div>
      <ImportRepertoire color={color} onDone={() => void refresh()} />
    </>
  );
}

function CommentEditor({ move, onSaved }: { move: RepertoireMoveDto; onSaved: () => void }) {
  const [text, setText] = useState(move.comment);
  const save = useMutation({
    mutationFn: () => api.updateRepertoireMove(move.id, text),
    onSuccess: onSaved,
  });
  return (
    <input
      aria-label={`Why ${move.san}?`}
      placeholder="Why this move? (idea, plan)"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        if (text !== move.comment) save.mutate();
      }}
    />
  );
}

function ImportRepertoire({ color, onDone }: { color: Color; onDone: () => void }) {
  const [pgn, setPgn] = useState('');
  const imp = useMutation({
    mutationFn: () => api.importRepertoire(color, pgn),
    onSuccess: onDone,
  });
  return (
    <div className="card">
      <h2>Import from PGN</h2>
      <p className="muted">
        Variations become branches and comments become the reasons for moves. Lines must start from
        the standard position.
      </p>
      <label>
        Repertoire PGN
        <textarea rows={5} value={pgn} onChange={(e) => setPgn(e.target.value)} />
      </label>
      <div className="row">
        <button
          className="button"
          disabled={!pgn.trim() || imp.isPending}
          onClick={() => imp.mutate()}
        >
          Import
        </button>
        {imp.data && (
          <span role="status">
            {imp.data.added} moves added, {imp.data.existing} already there.
          </span>
        )}
      </div>
      {imp.data && imp.data.errors.length > 0 && (
        <ul className="error-list">
          {imp.data.errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      {imp.isError && <p className="error">{imp.error.message}</p>}
    </div>
  );
}

/** Spaced-repetition drill: play your prepared move in each due position. */
function Drill({ color }: { color: Color }) {
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ['repertoire', 'drill', color],
    queryFn: () => api.drillNext(color),
    refetchOnWindowFocus: false,
  });
  if (isPending) return <p className="muted">Loading…</p>;
  if (isError) return <p className="error">{error.message}</p>;
  if (!data.position) {
    return (
      <div className="card">
        <p>No positions due for this colour.</p>
        <p className="muted">
          {data.nextDueAt
            ? `Next review: ${formatDate(data.nextDueAt)}.`
            : 'Add your own moves in Build to create drill positions.'}
        </p>
      </div>
    );
  }
  return (
    <DrillCard
      key={`${data.position.positionKey}-${data.dueCount}`}
      color={color}
      p={data.position}
      due={data.dueCount}
      onNext={() => void refetch()}
    />
  );
}

function DrillCard({
  color,
  p,
  due,
  onNext,
}: {
  color: Color;
  p: { positionKey: string; fen: string; line: string[] };
  due: number;
  onNext: () => void;
}) {
  const qc = useQueryClient();
  const [started] = useState(() => Date.now());
  const [played, setPlayed] = useState<string | null>(null);
  const attempt = useMutation({
    mutationFn: api.drillAttempt,
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['dashboard'] }),
  });
  const fen = played ? (fenAfterUci(p.fen, played) ?? p.fen) : p.fen;
  const lastMove = useMemo(() => (played ? squares(played) : null), [played]);
  const r: DrillAttemptResponse | undefined = attempt.data;

  return (
    <div className="training">
      <Board
        fen={fen}
        orientation={color}
        interactive={!played}
        lastMove={lastMove}
        onMove={(uci) => {
          setPlayed(uci);
          attempt.mutate({ color, positionKey: p.positionKey, uci, timeMs: Date.now() - started });
        }}
      />
      <div className="card">
        <p className="muted">{due} due</p>
        <p>
          {p.line.length ? <strong>{p.line.join(' ')}</strong> : 'Start position'}: play your
          prepared move.
        </p>
        {r && (
          <div role="status">
            <p>
              <strong>{r.correct ? '✓ Correct' : '✗ Not your prepared move'}</strong>{' '}
              <span className="muted">(you played {r.playedSan})</span>
            </p>
            <ul>
              {r.expected.map((m) => (
                <li key={m.san}>
                  <strong>{m.san}</strong>
                  {m.comment ? `: ${m.comment}` : ''}
                </li>
              ))}
            </ul>
            <p className="muted">Next review in {r.intervalDays} days.</p>
            <button className="button" onClick={onNext}>
              Next position
            </button>
          </div>
        )}
        {attempt.isError && (
          <>
            <p className="error">{attempt.error.message}</p>
            <button className="button secondary" onClick={() => setPlayed(null)}>
              Try again
            </button>
          </>
        )}
      </div>
    </div>
  );
}

const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)}%`);
const KIND: Record<string, string> = {
  you_deviated: 'You left your repertoire',
  opponent_deviated: 'Opponent surprised you',
  end_of_book: 'End of your preparation',
};

/** How the repertoire held up in real games: where it ended and where opponents surprised you. */
function GamesVsRepertoire({ color }: { color: Color }) {
  const { data, isPending, isError, error } = useQuery({
    queryKey: ['repertoire', 'games', color],
    queryFn: () => api.repertoireGames(color),
  });
  if (isPending) return <p className="muted">Loading…</p>;
  if (isError) return <p className="error">{error.message}</p>;
  if (data.games.length === 0) {
    return (
      <div className="card">
        <p className="muted">No games as {color} yet.</p>
      </div>
    );
  }
  return (
    <>
      <div className="grid">
        <div className="card">
          <h2>Positions to prepare next</h2>
          {data.unfamiliar.length === 0 ? (
            <p className="muted">Opponents have not left your preparation yet.</p>
          ) : (
            <ul>
              {data.unfamiliar.map((u) => (
                <li key={u.fen}>
                  <strong>{u.line.join(' ') || 'Start'}</strong>: opponents played{' '}
                  {u.replies.join(', ')} ({u.count} game{u.count === 1 ? '' : 's'}).
                </li>
              ))}
            </ul>
          )}
          <p className="takeaway muted">
            These are positions where you were on your own. Add a prepared reply in Build.
          </p>
        </div>
        <div className="card">
          <h2>Results by repertoire line</h2>
          {data.lines.length === 0 ? (
            <p className="muted">No game followed your repertoire yet.</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Line</th>
                  <th>Games</th>
                  <th>Score</th>
                  <th>You left it</th>
                </tr>
              </thead>
              <tbody>
                {data.lines.map((l) => (
                  <tr key={l.line.join(' ')}>
                    <td>{l.line.join(' ')}</td>
                    <td>{l.games}</td>
                    <td>{pct(l.score)}</td>
                    <td>{l.youDeviated}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
      <div className="card">
        <h2>Recent games</h2>
        <table className="table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Opponent</th>
              <th>Moves in book</th>
              <th>What happened</th>
            </tr>
          </thead>
          <tbody>
            {data.games.map((g) => (
              <tr key={g.gameId}>
                <td>{formatDate(g.playedAt)}</td>
                <td>
                  <Link to={`/games/${g.gameId}?ply=${g.deviation?.ply ?? 0}`}>{g.opponent}</Link>
                </td>
                <td>{g.inBook}</td>
                <td>
                  {g.deviation
                    ? `${KIND[g.deviation.kind]}: ${g.deviation.played ?? '?'}${
                        g.deviation.expected.length
                          ? ` (prepared: ${g.deviation.expected.join(', ')})`
                          : ''
                      }`
                    : g.inBook
                      ? 'Game ended inside your preparation'
                      : 'Never entered your repertoire'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
