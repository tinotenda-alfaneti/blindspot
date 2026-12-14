import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { parseGame, sanOf } from '@chesslab/chess-domain';
import type { GuessGameDetail } from '@chesslab/api-contracts';
import { Board } from '../../components/Board';
import { api } from '../../lib/api';
import { moveLabel } from '../games/SelfReview';

export function StudyPage() {
  const [playing, setPlaying] = useState<string | null>(null);
  return (
    <section>
      <div className="page-head">
        <h1>Guess the move</h1>
      </div>
      {playing ? (
        <Play id={playing} onBack={() => setPlaying(null)} />
      ) : (
        <List onPlay={setPlaying} />
      )}
    </section>
  );
}

function List({ onPlay }: { onPlay: (id: string) => void }) {
  const qc = useQueryClient();
  const games = useQuery({ queryKey: ['study'], queryFn: api.studyGames });
  const [title, setTitle] = useState('');
  const [side, setSide] = useState<'white' | 'black'>('white');
  const [pgn, setPgn] = useState('');
  const create = useMutation({
    mutationFn: api.createStudyGame,
    onSuccess: (g) => {
      void qc.invalidateQueries({ queryKey: ['study'] });
      setTitle('');
      setPgn('');
      onPlay(g.id);
    },
  });
  const del = useMutation({
    mutationFn: api.deleteStudyGame,
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['study'] }),
  });
  return (
    <>
      <p className="muted">
        Play through a master game from one side and guess each move before you see it: the best way
        to read a book like <em>Logical Chess: Move by Move</em>. Guess first, then read the
        author's explanation of the moves you missed. No engine involved.
      </p>
      {games.data && games.data.games.length > 0 && (
        <div className="card">
          <table className="table">
            <tbody>
              {games.data.games.map((g) => (
                <tr key={g.id}>
                  <td>
                    {g.title}
                    <div className="muted small">
                      as {g.side} · {g.total} moves to guess
                      {g.bestMatched !== null &&
                        ` · best ${g.bestMatched}/${g.total} (${Math.round((g.bestMatched / g.total) * 100)}%)`}
                    </div>
                  </td>
                  <td>
                    <button className="button" onClick={() => onPlay(g.id)}>
                      {g.attempts ? 'Play again' : 'Play'}
                    </button>{' '}
                    <button
                      className="link"
                      onClick={() => del.mutate(g.id)}
                      aria-label={`Delete ${g.title}`}
                    >
                      ×
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="card">
        <h2>Add a game</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate({ title: title.trim(), side, pgn });
          }}
        >
          <div className="row">
            <input
              placeholder="Title (e.g. Logical Chess, game 1)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
            <label>
              Guess for{' '}
              <select value={side} onChange={(e) => setSide(e.target.value as 'white' | 'black')}>
                <option value="white">White</option>
                <option value="black">Black</option>
              </select>
            </label>
          </div>
          <textarea
            rows={6}
            placeholder="Paste the game's PGN (or type the moves from the book: 1. e4 e5 2. Nf3 …)"
            value={pgn}
            onChange={(e) => setPgn(e.target.value)}
            required
            style={{ width: '100%', margin: '0.6rem 0' }}
          />
          <button className="button" disabled={create.isPending}>
            Add and play
          </button>
          {create.isError && <p className="error">{create.error.message}</p>}
        </form>
      </div>
    </>
  );
}

function Play({ id, onBack }: { id: string; onBack: () => void }) {
  const game = useQuery({ queryKey: ['study', id], queryFn: () => api.studyGame(id) });
  if (game.isPending) return <p className="muted">Loading…</p>;
  if (game.isError) return <p className="error">{game.error.message}</p>;
  return <Guess g={game.data} onBack={onBack} />;
}

interface Guessed {
  ply: number;
  guess: string;
  ok: boolean;
}

function Guess({ g, onBack }: { g: GuessGameDetail; onBack: () => void }) {
  const qc = useQueryClient();
  const positions = useMemo(() => {
    const r = parseGame(g.pgn);
    return r.ok ? r.game.positions : [];
  }, [g.pgn]);
  const last = positions.length - 1;
  const [ply, setPly] = useState(0);
  const [guesses, setGuesses] = useState<Guessed[]>([]);
  const result = useMutation({
    mutationFn: (matched: number) => api.studyResult(g.id, matched),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['study'] }),
  });
  const mine = (p: number) => positions[p]?.fen.split(' ')[1] === g.side[0];
  const finished = ply >= last;

  // The other side's moves play by themselves.
  useEffect(() => {
    if (finished || mine(ply)) return;
    const t = setTimeout(() => setPly((p) => p + 1), 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ply, finished]);

  const matched = guesses.filter((x) => x.ok).length;
  useEffect(() => {
    if (finished && guesses.length > 0 && !result.isSuccess && !result.isPending)
      result.mutate(matched);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);

  function onMove(uci: string) {
    const next = positions[ply + 1];
    if (!next) return;
    const ok = next.moveUci === uci;
    setGuesses((gs) => [
      ...gs,
      { ply: ply + 1, guess: sanOf(positions[ply]!.fen, uci) ?? uci, ok },
    ]);
    setPly(ply + 1);
  }

  const lastGuess = guesses.at(-1);
  const pos = positions[ply];
  if (!pos) return <p className="error">This PGN could not be read.</p>;
  const lastMove = pos.moveUci
    ? ([pos.moveUci.slice(0, 2), pos.moveUci.slice(2, 4)] as [string, string])
    : null;
  return (
    <div className="training">
      <Board
        key={ply}
        fen={pos.fen}
        orientation={g.side}
        interactive={!finished && mine(ply)}
        lastMove={lastMove}
        onMove={onMove}
      />
      <div>
        <div className="card">
          <h2>{g.title}</h2>
          <p className="muted">
            You guess {g.side === 'white' ? "White's" : "Black's"} moves · {matched} of{' '}
            {guesses.length} right so far ({g.total} in the game)
          </p>
          {lastGuess && (
            <p className={`puzzle-msg ${lastGuess.ok ? 'good' : 'bad'}`} role="status">
              {lastGuess.ok
                ? `✓ ${positions[lastGuess.ply]!.moveSan}: the game move.`
                : `✗ The game went ${positions[lastGuess.ply]!.moveSan} (you chose ${lastGuess.guess}).`}
            </p>
          )}
          {!finished && mine(ply) && <p>Your move: what would you play here?</p>}
          {!finished && (
            <button className="button secondary" onClick={onBack}>
              Stop
            </button>
          )}
        </div>
        {finished && (
          <div className="card" role="status">
            <h2>
              {matched} of {guesses.length} guessed (
              {guesses.length ? Math.round((matched / guesses.length) * 100) : 0}%)
            </h2>
            {guesses.some((x) => !x.ok) && (
              <>
                <p>Read the book's notes on the moves you missed:</p>
                <ul className="plain small">
                  {guesses
                    .filter((x) => !x.ok)
                    .map((x) => (
                      <li key={x.ply}>
                        {moveLabel(x.ply, positions[x.ply]!.moveSan)} (you chose {x.guess})
                      </li>
                    ))}
                </ul>
              </>
            )}
            <div className="row">
              <button
                className="button"
                onClick={() => {
                  setPly(0);
                  setGuesses([]);
                  result.reset();
                }}
              >
                Play again
              </button>
              <button className="button secondary" onClick={onBack}>
                Back
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
