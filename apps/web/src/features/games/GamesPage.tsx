import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { GameSummary } from '@chesslab/api-contracts';
import { timeClass } from '@chesslab/chess-domain';
import { Link } from 'react-router';
import { api } from '../../lib/api';
import { nameOf, outcomeFor } from '../../lib/format';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Icon } from '../../components/Icon';
import { LoadGames } from './LoadGames';

/** Analysis status as a mark: a green tick when done, a red cross (click to analyse) when not. */
function AnalysisCell({ game }: { game: GameSummary }) {
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const analyse = useMutation({
    mutationFn: () => api.analyse(game.id),
    onSuccess: () => {
      setConfirm(false);
      void qc.invalidateQueries({ queryKey: ['games'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
  const s = game.analysisStatus;
  if (s === 'done')
    return (
      <span className="mark ok" role="img" aria-label="Analysed" title="Analysed">
        <Icon name="check" size={16} />
      </span>
    );
  if (s === 'queued' || s === 'running')
    return (
      <span
        className="mark busy"
        role="img"
        aria-label={s === 'queued' ? 'Queued' : 'Analysing'}
        title={s === 'queued' ? 'Queued for analysis' : 'Analysing…'}
      />
    );
  return (
    <>
      <button
        className="mark no"
        aria-label={s === 'failed' ? 'Analysis failed: analyse again' : 'Not analysed: analyse it'}
        title={
          s === 'failed' ? 'Analysis failed. Click to try again' : 'Not analysed. Click to analyse'
        }
        onClick={() => setConfirm(true)}
      >
        <Icon name="close" size={16} />
      </button>
      {confirm && (
        <ConfirmDialog
          title="Analyse this game?"
          confirmLabel={analyse.isPending ? 'Starting…' : 'Analyse'}
          busy={analyse.isPending}
          onConfirm={() => analyse.mutate()}
          onCancel={() => setConfirm(false)}
        >
          <p>
            <strong>{nameOf(game)}</strong>
          </p>
          <p className="muted">
            Stockfish runs on this computer and takes a few minutes. Best not to start it while
            you're playing a live game.
          </p>
          {analyse.isError && <p className="error">{analyse.error.message}</p>}
        </ConfirmDialog>
      )}
    </>
  );
}

export function GamesPage() {
  const qc = useQueryClient();
  const { data, isPending, isError, error } = useQuery({
    queryKey: ['games'],
    queryFn: () => api.games(),
    // Keep statuses fresh while analyses are running.
    refetchInterval: (q) =>
      q.state.data?.games.some(
        (g) => g.analysisStatus === 'queued' || g.analysisStatus === 'running',
      )
        ? 5000
        : false,
  });
  const analyseAll = useMutation({
    mutationFn: api.analyseAll,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['games'] }),
  });

  return (
    <section>
      <h1>Games</h1>
      <div className="card">
        <div className="card-head">
          <h2>Your games {data && <span className="muted">({data.total})</span>}</h2>
          <div className="head-actions">
            <button
              className="button secondary"
              disabled={analyseAll.isPending}
              onClick={() => analyseAll.mutate()}
              title="Runs Stockfish on this computer for every stored game in the time classes chosen in Settings"
            >
              Analyse all
            </button>
            <LoadGames />
          </div>
        </div>
        {analyseAll.data && (
          <p className="muted">
            {analyseAll.data.queued > 0
              ? `Queued ${analyseAll.data.queued} game${analyseAll.data.queued === 1 ? '' : 's'} for analysis.`
              : 'Every game in your chosen time classes is already analysed or queued.'}
          </p>
        )}
        {analyseAll.isError && <p className="error">{analyseAll.error.message}</p>}
        {isPending && <p className="muted">Loading…</p>}
        {isError && <p className="error">{error.message}</p>}
        {data && data.games.length === 0 && (
          <p className="muted">No games yet. Use Load games to bring some in.</p>
        )}
        {data && data.games.length > 0 && (
          <table className="table">
            <thead>
              <tr>
                <th>Game</th>
                <th>Time</th>
                <th>Result</th>
                <th>Opening</th>
                <th>Moves</th>
                <th className="mark-cell">Analysed</th>
              </tr>
            </thead>
            <tbody>
              {data.games.map((g) => {
                const outcome = outcomeFor(g);
                return (
                  <tr key={g.id}>
                    <td>
                      <Link to={`/games/${g.id}`}>{nameOf(g)}</Link>
                    </td>
                    <td className="muted">{timeClass(g.timeControl) ?? '—'}</td>
                    <td>
                      <span className={`outcome outcome-${outcome}`}>
                        {outcome === 'unknown' ? g.result : outcome}
                      </span>
                    </td>
                    <td>{g.opening ?? g.eco ?? '—'}</td>
                    <td>{Math.ceil(g.plies / 2)}</td>
                    <td className="mark-cell">
                      <AnalysisCell game={g} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
