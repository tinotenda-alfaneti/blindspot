import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { fenAfterUci } from '@chesslab/chess-domain';
import type {
  PlayoutDrillDto,
  PlayoutGamePositionDto,
  PlayoutLevel,
  PlayoutMoveResponse,
} from '@chesslab/api-contracts';
import { Board } from '../../components/Board';
import { api } from '../../lib/api';

/** One position to play out: a drill or a position from the player's games. */
export interface Session {
  kind: 'endgame' | 'convert' | 'hold';
  ref: string;
  title: string;
  fen: string;
  side: 'white' | 'black';
  goal: PlayoutDrillDto['goal'];
  moveLimit: number;
  idea: string;
  level: PlayoutLevel;
  gameId?: string;
}

const LEVELS: [PlayoutLevel, string][] = [
  ['beginner', 'Beginner'],
  ['club', 'Club (~1500)'],
  ['strong', 'Strong (~2000)'],
  ['max', 'Full strength'],
];

export const goalText = (s: Pick<Session, 'goal' | 'moveLimit'>) =>
  ({
    mate: `Checkmate within ${s.moveLimit} moves.`,
    promote: `Promote the pawn safely within ${s.moveLimit} moves.`,
    draw: `Hold the draw: ${s.moveLimit} moves, or a drawn position.`,
    convert: `Keep your winning advantage for ${s.moveLimit} moves, or win.`,
    hold: `Stay in the game for ${s.moveLimit} moves without the position collapsing.`,
  })[s.goal];

const fromDrill = (d: PlayoutDrillDto): Session => ({
  kind: 'endgame',
  ref: d.id,
  title: d.title,
  fen: d.fen,
  side: d.side,
  goal: d.goal,
  moveLimit: d.moveLimit,
  idea: d.idea,
  level: 'max',
});

const fromGame = (g: PlayoutGamePositionDto): Session => ({
  kind: g.kind,
  ref: g.ref,
  title: `${g.kind === 'convert' ? 'Convert' : 'Hold'}: ${g.gameName}`,
  fen: g.fen,
  side: g.side,
  goal: g.goal,
  moveLimit: g.moveLimit,
  idea:
    g.kind === 'convert'
      ? `You were winning here (${g.playerWin}% winning chances) and let it slip in the game. Keep it simple: trade pieces, stop counterplay, and use CCTV on every move.`
      : `After a mistake in the game you were worse (${g.playerWin}%). Make it hard: keep pieces on, find active moves, and look for every check, capture and threat.`,
  level: 'strong',
  gameId: g.gameId,
});

export function PlayoutPage() {
  const list = useQuery({ queryKey: ['playouts'], queryFn: api.playouts });
  const [session, setSession] = useState<Session | null>(null);
  if (session)
    return (
      <section>
        <div className="page-head">
          <h1>Play it out</h1>
        </div>
        <Playout
          key={`${session.ref}-${session.level}`}
          s={session}
          onBack={() => setSession(null)}
        />
      </section>
    );
  const data = list.data;
  return (
    <section>
      <div className="page-head">
        <h1>Play it out</h1>
      </div>
      <p className="muted">
        Finding one move is not enough: games are won by playing on correctly. Play these positions
        against Stockfish until the end. The engine only runs while you play.
      </p>
      {list.isError && <p className="error">{list.error.message}</p>}
      {data && (
        <>
          <h2>Endgame drills</h2>
          <div className="drill-grid">
            {data.drills.map((d) => (
              <div key={d.id} className="card drill">
                <h3>{d.title}</h3>
                <p className="muted small">{goalText(d)}</p>
                <p className="small">{d.idea}</p>
                <div className="row">
                  <span className="muted small">
                    {'●'.repeat(d.level)}
                    {'○'.repeat(3 - d.level)}
                    {d.tries > 0 && ` · ${d.successes}/${d.tries} done`}
                  </span>
                  <button className="button" onClick={() => setSession(fromDrill(d))}>
                    Play
                  </button>
                </div>
              </div>
            ))}
          </div>
          <h2>From your games</h2>
          {data.fromGames.length === 0 ? (
            <p className="muted">
              Analyse games to get positions you were winning, or had to save.
            </p>
          ) : (
            <table className="table">
              <tbody>
                {data.fromGames.map((g) => (
                  <tr key={`${g.kind}-${g.ref}`}>
                    <td>
                      <span className="chip">{g.kind === 'convert' ? 'Convert' : 'Hold'}</span>
                    </td>
                    <td>
                      <Link to={`/games/${g.gameId}?ply=${g.ply}`}>{g.gameName}</Link>
                      <div className="muted small">
                        move {Math.ceil(g.ply / 2)} · you had {g.playerWin}% winning chances
                        {g.tries > 0 && ` · ${g.successes}/${g.tries} done`}
                      </div>
                    </td>
                    <td>
                      <button className="button secondary" onClick={() => setSession(fromGame(g))}>
                        Play
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </section>
  );
}

export function Playout({ s, onBack }: { s: Session; onBack: () => void }) {
  const qc = useQueryClient();
  const [level, setLevel] = useState<PlayoutLevel>(s.level);
  const [moves, setMoves] = useState<string[]>([]);
  const [fens, setFens] = useState<string[]>([s.fen]);
  const [pending, setPending] = useState<string | null>(null);
  const [verdict, setVerdict] = useState<PlayoutMoveResponse['verdict'] | null>(null);
  const [lastWin, setLastWin] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const finish = useMutation({
    mutationFn: api.playoutFinish,
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['playouts'] }),
  });

  const fen = pending ?? fens.at(-1)!;
  const over = verdict && verdict.status !== 'continue';
  const record = (result: 'success' | 'fail' | 'resigned', reason: string, all: string[]) =>
    finish.mutate({
      kind: s.kind,
      ref: s.ref,
      startFen: s.fen,
      side: s.side,
      goal: s.goal,
      level,
      moves: all,
      result,
      reason,
    });

  async function onMove(uci: string) {
    if (pending || over) return;
    const after = fenAfterUci(fens.at(-1)!, uci);
    if (!after) return;
    setPending(after);
    setError(null);
    const all = [...moves, uci];
    try {
      const r = await api.playoutMove({
        startFen: s.fen,
        moves: all,
        goal: s.goal,
        side: s.side,
        moveLimit: s.moveLimit,
        level,
      });
      const nextMoves = r.reply ? [...all, r.reply.uci] : all;
      setMoves(nextMoves);
      setFens((f) => (r.reply ? [...f, after, r.fen] : [...f, after]));
      if (r.playerWin !== null) setLastWin(r.playerWin);
      setVerdict(r.verdict);
      if (r.verdict.status !== 'continue')
        record(r.verdict.status, r.verdict.reason ?? '', nextMoves);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPending(null);
    }
  }

  const lastUci = moves.at(-1);
  const playerMoves = Math.ceil(moves.length / 2);
  return (
    <div className="training">
      <Board
        fen={fen}
        orientation={s.side}
        interactive={!pending && !over && fen.split(' ')[1] === s.side[0]}
        lastMove={lastUci && !pending ? [lastUci.slice(0, 2), lastUci.slice(2, 4)] : null}
        onMove={(u) => void onMove(u)}
      />
      <div>
        <div className="card">
          <h2>{s.title}</h2>
          <p>
            <strong>{goalText(s)}</strong> You play {s.side === 'white' ? 'White' : 'Black'}.
          </p>
          <p className="muted">{s.idea}</p>
          {moves.length === 0 ? (
            <label>
              Engine strength{' '}
              <select value={level} onChange={(e) => setLevel(e.target.value as PlayoutLevel)}>
                {LEVELS.map(([l, label]) => (
                  <option key={l} value={l}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p className="muted">
              Move {playerMoves} of {s.moveLimit} · {LEVELS.find(([l]) => l === level)?.[1]}
              {pending && ' · engine thinking…'}
            </p>
          )}
          {error && <p className="error">{error}</p>}
          {!over && (
            <div className="row">
              <button className="button secondary" onClick={onBack}>
                Back
              </button>
              {moves.length > 0 && (
                <button
                  className="button secondary"
                  onClick={() => {
                    const v = { status: 'fail' as const, reason: 'You resigned.' };
                    setVerdict(v);
                    record('resigned', v.reason, moves);
                  }}
                >
                  Resign
                </button>
              )}
            </div>
          )}
        </div>
        {over && (
          <div
            className={`card feedback-${verdict.status === 'success' ? 'best' : 'incorrect'}`}
            role="status"
          >
            <h2>{verdict.status === 'success' ? 'Done!' : 'Not this time.'}</h2>
            <p>{verdict.reason}</p>
            {lastWin !== null && (
              <p className="muted">Your winning chances at the end: {lastWin}%.</p>
            )}
            <div className="row">
              <button
                className="button"
                autoFocus
                onClick={() => {
                  setMoves([]);
                  setFens([s.fen]);
                  setVerdict(null);
                  setLastWin(null);
                  finish.reset();
                }}
              >
                Try again
              </button>
              <button className="button secondary" onClick={onBack}>
                Back to the list
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
