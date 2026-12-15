import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams, useSearchParams } from 'react-router';
import { sanLine } from '@blindspot/chess-domain';
import type { AnalysisDto, GameDetail, SelfReviewResponse } from '@blindspot/api-contracts';
import { Board } from '../../components/Board';
import { EvalGraph, type EvalPoint } from '../../components/charts/EvalGraph';
import { api } from '../../lib/api';
import { formatEval, formatEvalForPosition, whiteWin } from '../../lib/eval';
import { nameOf, outcomeFor } from '../../lib/format';
import { categoryLabel } from '../../lib/labels';
import { Icon } from '../../components/Icon';
import { PlayLineButton } from '../../components/LinePlayer';
import { moveLabel, ReviewComparison, SelfReviewPanel } from './SelfReview';

export function GamePage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const game = useQuery({ queryKey: ['game', id], queryFn: () => api.game(id) });
  const analysis = useQuery({
    queryKey: ['analysis', id],
    queryFn: () => api.analysis(id),
    refetchInterval: (q) => {
      const s = q.state.data?.analysis?.status;
      return s === 'queued' || s === 'running' ? 2000 : false;
    },
  });
  const analyse = useMutation({
    mutationFn: () => api.analyse(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['analysis', id] });
      void qc.invalidateQueries({ queryKey: ['games'] });
    },
  });

  const review = useQuery({ queryKey: ['review', id], queryFn: () => api.selfReview(id) });

  if (game.isPending || review.isPending) return <p className="muted">Loading…</p>;
  if (game.isError) return <p className="error">{game.error.message}</p>;
  if (review.isError) return <p className="error">{review.error.message}</p>;
  return (
    <GameView
      game={game.data}
      review={review.data}
      fullAnalysis={analysis.data?.analysis ?? null}
      onAnalyse={() => analyse.mutate()}
      analysing={analyse.isPending}
      analyseError={analyse.error?.message ?? null}
    />
  );
}

interface ViewProps {
  game: GameDetail;
  review: SelfReviewResponse;
  fullAnalysis: AnalysisDto | null;
  onAnalyse: () => void;
  analysing: boolean;
  analyseError: string | null;
}

function GameView({ game, review, fullAnalysis, onAnalyse, analysing, analyseError }: ViewProps) {
  const last = game.positions.length - 1;
  // Until the player has reviewed the game themselves, the engine stays hidden.
  const [skipped, setSkipped] = useState(false);
  const selfMode = !review.submittedAt && !skipped && game.playerColor !== null;
  const analysis = selfMode ? null : fullAnalysis;
  const [params] = useSearchParams();
  const [ply, setPly] = useState(() => Math.max(0, Math.min(last, Number(params.get('ply')) || 0)));
  const go = (p: number) => setPly(Math.max(0, Math.min(last, p)));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const map: Record<string, (p: number) => number> = {
        ArrowLeft: (p) => p - 1,
        ArrowRight: (p) => p + 1,
        Home: () => 0,
        End: () => last,
      };
      const f = map[e.key];
      if (f) {
        e.preventDefault();
        setPly((p) => Math.max(0, Math.min(last, f(p))));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [last]);

  const evals = useMemo(() => new Map((analysis?.evals ?? []).map((e) => [e.ply, e])), [analysis]);
  const mistakes = useMemo(() => analysis?.mistakes ?? [], [analysis]);
  const pos = game.positions[ply]!;
  const ev = evals.get(ply);
  const mistakeHere = mistakes.find((m) => m.ply === ply);

  const points: EvalPoint[] = useMemo(
    () =>
      game.positions.map((p) => ({
        ply: p.ply,
        win: whiteWin(evals.get(p.ply), p.fen),
        label: `${moveLabel(p.ply, p.moveSan)} · ${formatEvalForPosition(evals.get(p.ply)) || '—'}`,
      })),
    [game.positions, evals],
  );

  const lines = useMemo(
    () => (ev?.lines ?? []).map((l) => ({ eval: formatEval(l), san: sanLine(pos.fen, l.pv, 10) })),
    [ev, pos.fen],
  );

  const status = analysis?.status;
  const running = status === 'queued' || status === 'running';
  const lastMove: [string, string] | null = pos.moveUci
    ? [pos.moveUci.slice(0, 2), pos.moveUci.slice(2, 4)]
    : null;
  const win = whiteWin(ev, pos.fen);

  const orientation = game.playerColor ?? 'white';
  const top = orientation === 'white' ? 'black' : 'white';

  return (
    <section>
      <Link className="back" to="/games">
        <Icon name="back" size={16} /> Games
      </Link>
      <h1>
        {nameOf(game)} <span className="muted">{game.result}</span>
      </h1>
      <div className="game-meta">
        <span>{game.opening ?? game.eco ?? 'Unknown opening'}</span>
        {game.timeControl && <span>{game.timeControl}</span>}
        {game.playerColor && (
          <span className={`outcome outcome-${outcomeFor(game)}`}>{outcomeFor(game)}</span>
        )}
      </div>

      <div className="training">
        <div className="board-col">
          <PlayerBar game={game} color={top} />
          <div className="board-row">
            {!selfMode && (
              <div
                className={`eval-bar${orientation === 'black' ? ' flipped' : ''}`}
                aria-label="Evaluation bar"
                title={formatEvalForPosition(ev)}
              >
                <div className="eval-bar-white" style={{ height: `${win ?? 50}%` }} />
              </div>
            )}
            <Board fen={pos.fen} orientation={orientation} lastMove={lastMove} />
          </div>
          <PlayerBar game={game} color={orientation} />
          <div className="nav-buttons">
            <button className="button secondary" onClick={() => go(0)} aria-label="First move">
              <Icon name="first" />
            </button>
            <button
              className="button secondary"
              onClick={() => go(ply - 1)}
              aria-label="Previous move"
            >
              <Icon name="prev" />
            </button>
            <button className="button secondary" onClick={() => go(ply + 1)} aria-label="Next move">
              <Icon name="next" />
            </button>
            <button className="button secondary" onClick={() => go(last)} aria-label="Last move">
              <Icon name="last" />
            </button>
          </div>
        </div>

        <div className="side-panel">
          {mistakeHere && (
            <div className="card feedback-incorrect">
              <p>
                <span className={`sev-badge sev-${mistakeHere.severity}`}>
                  {mistakeHere.severity}
                </span>{' '}
                <span className="chip">{categoryLabel(mistakeHere.category)}</span>
              </p>
              <p>{mistakeHere.explanation}</p>
              <p className="muted">
                Best was {mistakeHere.bestSan}.{' '}
                <button className="link" onClick={() => go(ply - 1)}>
                  See the position before
                </button>
              </p>
              <div className="chips">
                <PlayLineButton
                  label={`Best line (${mistakeHere.bestSan})`}
                  line={{
                    fen: game.positions[ply - 1]?.fen ?? pos.fen,
                    san: mistakeHere.bestLine,
                    title: `Instead of ${mistakeHere.playedSan}: ${mistakeHere.bestSan}`,
                    orientation,
                  }}
                />
                <PlayLineButton
                  label="Their reply"
                  line={{
                    fen: pos.fen,
                    san: mistakeHere.replyLine,
                    title: `After ${mistakeHere.playedSan}`,
                    orientation,
                  }}
                />
              </div>
            </div>
          )}

          <div className="card">
            <h2>
              {moveLabel(ply, pos.moveSan)}{' '}
              {ev && <span className="chip">{formatEvalForPosition(ev)}</span>}
            </h2>
            <MoveList
              game={game}
              ply={ply}
              onSelect={go}
              mistakePlies={new Map(mistakes.map((m) => [m.ply, m.severity]))}
            />
          </div>

          {selfMode && (
            <SelfReviewPanel
              game={game}
              review={review}
              ply={ply}
              go={go}
              onSkip={() => setSkipped(true)}
            />
          )}
          {!selfMode && <ReviewComparison game={game} review={review} go={go} />}

          {!selfMode && (
            <div className="card">
              <h2>Analysis</h2>
              {!analysis && <p className="muted">This game hasn't been analysed yet.</p>}
              {running && (
                <p>
                  {status === 'queued' ? 'Waiting for the engine…' : 'Analysing…'}{' '}
                  {analysis!.progress}/{analysis!.total}{' '}
                  <progress value={analysis!.progress} max={analysis!.total} />
                </p>
              )}
              {status === 'failed' && <p className="error">Analysis failed: {analysis!.error}</p>}
              {status === 'done' && (
                <p className="muted">
                  {analysis!.engine} · depth {analysis!.limits.depth} · {mistakes.length} mistake
                  {mistakes.length === 1 ? '' : 's'} found
                </p>
              )}
              {!running && (
                <button className="button" onClick={onAnalyse} disabled={analysing}>
                  {analysis ? 'Analyse again' : 'Analyse with Stockfish'}
                </button>
              )}
              {analyseError && <p className="error">{analyseError}</p>}
              {analysis && analysis.evals.length > 0 && (
                <EvalGraph points={points} mistakes={mistakes} currentPly={ply} onSelect={go} />
              )}
            </div>
          )}

          {lines.length > 0 && (
            <div className="card">
              <h2>Engine lines</h2>
              <ol className="pv">
                {lines.map((l, i) => (
                  <li key={i}>
                    <strong>{l.eval}</strong> <span className="line">{l.san.join(' ')}</span>
                    <PlayLineButton
                      line={{
                        fen: pos.fen,
                        san: l.san,
                        title: `Engine line · ${l.eval}`,
                        orientation,
                      }}
                    />
                  </li>
                ))}
              </ol>
            </div>
          )}

          {mistakes.length > 0 && (
            <div className="card">
              <h2>Your mistakes</h2>
              <ul className="plain">
                {mistakes.map((m) => (
                  <li key={m.id}>
                    <button className="link" onClick={() => go(m.ply)}>
                      {moveLabel(m.ply, m.playedSan)}
                    </button>{' '}
                    <span className={`sev-badge sev-${m.severity}`}>{m.severity}</span>{' '}
                    <span className="muted">{categoryLabel(m.category)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function PlayerBar({ game, color }: { game: GameDetail; color: 'white' | 'black' }) {
  return (
    <div className="player-bar">
      <span className={`avatar ${color}`} aria-hidden="true">
        {color === 'white' ? '♔' : '♚'}
      </span>
      <span>{color === 'white' ? game.white : game.black}</span>
      {game.playerColor === color && <span className="you">You</span>}
    </div>
  );
}

/**
 * Keeps the current move visible inside the move table only. scrollIntoView would also
 * scroll the page, which on a phone (where the table sits below the board) drags the
 * board out of sight on every move.
 */
function keepInView(el: HTMLElement | null) {
  const box = el?.closest<HTMLElement>('.movetable');
  if (!el || !box || box.scrollHeight <= box.clientHeight) return;
  const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
  if (top < box.scrollTop) box.scrollTop = top;
  else if (top + el.offsetHeight > box.scrollTop + box.clientHeight)
    box.scrollTop = top + el.offsetHeight - box.clientHeight;
}

function MoveList({
  game,
  ply,
  onSelect,
  mistakePlies,
}: {
  game: GameDetail;
  ply: number;
  onSelect: (p: number) => void;
  mistakePlies: Map<number, string>;
}) {
  const moves = game.positions.slice(1);
  const rows: (typeof moves)[] = [];
  for (const p of moves) {
    if (p.ply % 2 === 1 || rows.length === 0) rows.push([]);
    rows[rows.length - 1]!.push(p);
  }
  const cell = (p: (typeof moves)[number] | undefined) =>
    p ? (
      <button
        className={`move ${p.ply === ply ? 'active' : ''} ${mistakePlies.has(p.ply) ? `mv-${mistakePlies.get(p.ply)}` : ''}`}
        onClick={() => onSelect(p.ply)}
        ref={p.ply === ply ? keepInView : undefined}
      >
        {p.moveSan}
      </button>
    ) : null;
  return (
    <div className="movetable">
      <table>
        <tbody>
          {rows.map((r) => {
            const first = r[0]!;
            const white = first.ply % 2 === 1 ? first : undefined;
            const black = white ? r[1] : first;
            return (
              <tr key={first.ply}>
                <td className="num">{Math.ceil(first.ply / 2)}.</td>
                <td>{cell(white)}</td>
                <td>{cell(black)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
