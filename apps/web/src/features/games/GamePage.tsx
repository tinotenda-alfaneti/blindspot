import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams, useSearchParams } from 'react-router';
import { sanLine } from '@chesslab/chess-domain';
import type { AnalysisDto, GameDetail } from '@chesslab/api-contracts';
import { Board } from '../../components/Board';
import { EvalGraph, type EvalPoint } from '../../components/charts/EvalGraph';
import { api } from '../../lib/api';
import { formatEval, formatEvalForPosition, whiteWin } from '../../lib/eval';
import { formatDate, outcomeFor } from '../../lib/format';
import { categoryLabel } from '../../lib/labels';

const moveLabel = (ply: number, san: string | null) =>
  san ? `${Math.ceil(ply / 2)}${ply % 2 ? '.' : '...'} ${san}` : 'Start';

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

  if (game.isPending) return <p className="muted">Loading…</p>;
  if (game.isError) return <p className="error">{game.error.message}</p>;
  return (
    <GameView
      game={game.data}
      analysis={analysis.data?.analysis ?? null}
      onAnalyse={() => analyse.mutate()}
      analysing={analyse.isPending}
      analyseError={analyse.error?.message ?? null}
    />
  );
}

interface ViewProps {
  game: GameDetail;
  analysis: AnalysisDto | null;
  onAnalyse: () => void;
  analysing: boolean;
  analyseError: string | null;
}

function GameView({ game, analysis, onAnalyse, analysing, analyseError }: ViewProps) {
  const last = game.positions.length - 1;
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

  return (
    <section>
      <p>
        <Link to="/games">← Games</Link>
      </p>
      <h1>
        {game.white} vs {game.black} <span className="muted">{game.result}</span>
      </h1>
      <p className="muted">
        {formatDate(game.playedAt)} · {game.opening ?? game.eco ?? 'Unknown opening'} ·{' '}
        {game.timeControl ?? '—'}
        {game.playerColor && (
          <>
            {' '}
            · you played {game.playerColor} · {outcomeFor(game)}
          </>
        )}
      </p>

      <div className="training">
        <div>
          <div className="board-row">
            <div className="eval-bar" aria-label="Evaluation bar" title={formatEvalForPosition(ev)}>
              <div className="eval-bar-white" style={{ height: `${win ?? 50}%` }} />
            </div>
            <Board fen={pos.fen} orientation={game.playerColor ?? 'white'} lastMove={lastMove} />
          </div>
          <div className="row">
            <button className="button secondary" onClick={() => go(0)} aria-label="First move">
              ⏮
            </button>
            <button
              className="button secondary"
              onClick={() => go(ply - 1)}
              aria-label="Previous move"
            >
              ◀
            </button>
            <button className="button secondary" onClick={() => go(ply + 1)} aria-label="Next move">
              ▶
            </button>
            <button className="button secondary" onClick={() => go(last)} aria-label="Last move">
              ⏭
            </button>
            <span className="muted">
              {moveLabel(ply, pos.moveSan)} {ev && <strong>{formatEvalForPosition(ev)}</strong>}
            </span>
          </div>
        </div>

        <div>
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
            </div>
          )}

          {lines.length > 0 && (
            <div className="card">
              <h2>Engine lines</h2>
              <ol className="pv">
                {lines.map((l, i) => (
                  <li key={i}>
                    <strong>{l.eval}</strong> <span className="line">{l.san.join(' ')}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          <div className="card">
            <h2>Moves</h2>
            <MoveList
              game={game}
              ply={ply}
              onSelect={go}
              mistakePlies={new Map(mistakes.map((m) => [m.ply, m.severity]))}
            />
          </div>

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
  return (
    <div className="movelist">
      {game.positions.slice(1).map((p) => (
        <span key={p.ply}>
          {p.ply % 2 === 1 && <span className="muted">{Math.ceil(p.ply / 2)}.</span>}
          <button
            className={`move ${p.ply === ply ? 'active' : ''} ${mistakePlies.has(p.ply) ? `mv-${mistakePlies.get(p.ply)}` : ''}`}
            onClick={() => onSelect(p.ply)}
          >
            {p.moveSan}
          </button>
        </span>
      ))}
    </div>
  );
}
