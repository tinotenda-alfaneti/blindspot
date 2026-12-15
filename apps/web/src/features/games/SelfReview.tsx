import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type {
  CriticalDto,
  GameDetail,
  SelfReviewMarkDto,
  SelfReviewResponse,
} from '@blindspot/api-contracts';
import { api } from '../../lib/api';

export const moveLabel = (ply: number, san: string | null) =>
  san ? `${Math.ceil(ply / 2)}${ply % 2 ? '.' : '...'} ${san}` : 'Start';

const secs = (ms: number | null) => (ms === null ? '—' : `${Math.round(ms / 1000)} s`);

const REASONS: Record<CriticalDto['reasons'][number], string> = {
  mistake: 'you went wrong',
  only_move: 'only one move held',
  chance: 'your opponent slipped',
};

/** Before the engine: the player marks the moments that mattered and what they thought. */
export function SelfReviewPanel({
  game,
  review,
  ply,
  go,
  onSkip,
}: {
  game: GameDetail;
  review: SelfReviewResponse;
  ply: number;
  go: (p: number) => void;
  onSkip: () => void;
}) {
  const qc = useQueryClient();
  const [marks, setMarks] = useState<SelfReviewMarkDto[]>(review.marks);
  const [dirty, setDirty] = useState(false);
  const done = (r: SelfReviewResponse) => {
    qc.setQueryData(['review', game.id], r);
    void qc.invalidateQueries({ queryKey: ['plan'] });
    setDirty(false);
  };
  const save = useMutation({
    mutationFn: () => api.saveSelfReview(game.id, marks),
    onSuccess: done,
  });
  const submit = useMutation({
    mutationFn: () => api.submitSelfReview(game.id, marks),
    onSuccess: done,
  });

  // Save the draft a moment after each change, so nothing is lost when leaving the page.
  useEffect(() => {
    if (!dirty) return;
    const t = setTimeout(() => save.mutate(), 1200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marks, dirty]);

  const update = (next: SelfReviewMarkDto[]) => {
    setMarks([...next].sort((a, b) => a.ply - b.ply));
    setDirty(true);
  };
  const here = marks.find((m) => m.ply === ply);
  const pos = game.positions[ply];
  const unused = review.pgnNotes.filter((n) => !marks.some((m) => m.ply === n.ply));

  return (
    <div className="card self-review">
      <h2>Review it yourself first</h2>
      <p className="muted small">
        Step through the game. Mark each moment that mattered: a hard choice, a threat, a chance, or
        where it went wrong. Write what you thought there. Then compare with the engine.
      </p>
      {ply > 0 && pos && (
        <div className="mark-box">
          {here ? (
            <>
              <label className="small">
                Your note on <strong>{moveLabel(ply, pos.moveSan)}</strong>
                <textarea
                  rows={2}
                  value={here.note}
                  onChange={(e) =>
                    update(marks.map((m) => (m.ply === ply ? { ...m, note: e.target.value } : m)))
                  }
                />
              </label>
              <button className="link" onClick={() => update(marks.filter((m) => m.ply !== ply))}>
                Remove this mark
              </button>
            </>
          ) : (
            <button
              className="button secondary"
              onClick={() => update([...marks, { ply, note: '' }])}
            >
              Mark {moveLabel(ply, pos.moveSan)} as critical
            </button>
          )}
        </div>
      )}
      {unused.length > 0 && (
        <div className="pgn-notes">
          <p className="small">
            Your PGN has {unused.length} note{unused.length === 1 ? '' : 's'}.{' '}
            <button className="link" onClick={() => update([...marks, ...unused])}>
              Use them as marks
            </button>
          </p>
        </div>
      )}
      {marks.length > 0 && (
        <ul className="plain marks">
          {marks.map((m) => (
            <li key={m.ply}>
              <button className="link" onClick={() => go(m.ply)}>
                {moveLabel(m.ply, game.positions[m.ply]?.moveSan ?? null)}
              </button>{' '}
              <span className="muted small">{m.note || 'no note'}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="row">
        <button
          className="button"
          disabled={submit.isPending || marks.length === 0}
          onClick={() => submit.mutate()}
        >
          {review.analysed ? 'Finish and compare' : 'Finish review'}
        </button>
        <button className="link" onClick={onSkip}>
          Skip to the engine
        </button>
        {save.isPending && <span className="muted small">Saving…</span>}
      </div>
      {!review.analysed && (
        <p className="muted small">The comparison appears once the game is analysed.</p>
      )}
      {(save.isError || submit.isError) && (
        <p className="error">{(save.error ?? submit.error)?.message}</p>
      )}
    </div>
  );
}

/** After the review: which critical moments the player saw, and how they used the clock. */
export function ReviewComparison({
  game,
  review,
  go,
}: {
  game: GameDetail;
  review: SelfReviewResponse;
  go: (p: number) => void;
}) {
  const c = review.comparison;
  if (!c) return null;
  const total = c.found.length + c.missed.length;
  const san = (p: number) => moveLabel(p, game.positions[p]?.moveSan ?? null);
  const note = (p: number) => review.marks.find((m) => Math.abs(m.ply - p) <= 2)?.note;
  const t = review.timeUse;
  return (
    <div className="card">
      <h2>Your review vs the engine</h2>
      <p className="takeaway">
        {total === 0
          ? 'The engine found no critical moments in this game.'
          : `You spotted ${c.found.length} of ${total} critical moments.`}
      </p>
      {c.missed.length > 0 && (
        <>
          <h3>You didn't mark</h3>
          <ul className="plain">
            {c.missed.map((m) => (
              <li key={m.ply}>
                <button className="link" onClick={() => go(m.ply)}>
                  {san(m.ply)}
                </button>{' '}
                <span className="muted small">{m.reasons.map((r) => REASONS[r]).join(', ')}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {c.found.length > 0 && (
        <>
          <h3>You saw</h3>
          <ul className="plain">
            {c.found.map((m) => (
              <li key={m.ply}>
                <button className="link" onClick={() => go(m.ply)}>
                  {san(m.ply)}
                </button>{' '}
                <span className="muted small">
                  {m.reasons.map((r) => REASONS[r]).join(', ')}
                  {note(m.ply) ? ` · you wrote: "${note(m.ply)}"` : ''}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {c.extra.length > 0 && (
        <p className="muted small">
          Marked, but not critical for the engine: {c.extra.map(san).join(', ')}. Worth a second
          look: was it really in danger?
        </p>
      )}
      {t && t.moves > 0 && (
        <>
          <h3>Your clock</h3>
          <p className="small">
            Critical moments: {secs(t.avgCriticalMs)} a move on average; other moves{' '}
            {secs(t.avgOtherMs)}.
            {t.avgCriticalMs !== null &&
              t.avgOtherMs !== null &&
              t.avgCriticalMs < t.avgOtherMs &&
              ' You spent less time where it mattered most.'}
          </p>
          <ul className="plain small">
            {t.rushedCritical.length > 0 && (
              <li>Rushed at a critical moment: {t.rushedCritical.map(san).join(', ')}.</li>
            )}
            {t.fastMistakes.length > 0 && (
              <li>Mistakes played in under 10 seconds: {t.fastMistakes.map(san).join(', ')}.</li>
            )}
            {t.slowEasy.length > 0 && (
              <li>
                Long thinks on easy moves (forced or recaptures): {t.slowEasy.map(san).join(', ')}.
              </li>
            )}
          </ul>
        </>
      )}
    </div>
  );
}
