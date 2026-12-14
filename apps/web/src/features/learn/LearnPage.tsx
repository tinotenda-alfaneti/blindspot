import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import type {
  RecommendationDto,
  ResourceFile,
  ResourceStatus,
  TransferDto,
} from '@chesslab/api-contracts';
import { api } from '../../lib/api';
import { formatDate } from '../../lib/format';

const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)}%`);
const STATUS: Record<ResourceStatus, string> = {
  started: 'Started',
  completed: 'Completed',
  not_useful: 'Not useful',
};

const VERIFIED = {
  fetch: 'checked',
  source: 'confirmed in Lichess source',
  oembed: 'video confirmed',
} as const;

/** Resources open on their own site (Lichess, YouTube). */
function ResourceLink({ r }: { r: ResourceFile }) {
  return (
    <>
      <a href={r.url} target="_blank" rel="noreferrer noopener">
        {r.title} ↗
      </a>
      {r.author && <span className="muted"> · {r.author}</span>}
    </>
  );
}

export function LearnPage() {
  const { data, isPending, isError, error } = useQuery({
    queryKey: ['pathways'],
    queryFn: api.pathways,
  });
  if (isPending) return <p className="muted">Loading…</p>;
  if (isError) return <p className="error">{error.message}</p>;

  const persistent = data.needs.filter((n) => n.persistent);
  return (
    <section>
      <h1>Learn</h1>
      <p className="muted">
        Free resources chosen from the mistakes that keep coming back in your own games. They add to
        your training; they do not replace it.
      </p>

      <div className="card">
        <h2>Recommended now</h2>
        {data.analysedGames < 3 ? (
          <p className="muted">
            Analyse at least 3 games first. <Link to="/games">Go to games</Link>.
          </p>
        ) : data.recommendations.length === 0 ? (
          <p className="muted">
            {persistent.length === 0
              ? 'No weakness shows up in 3 or more of your recent games. Keep training your exercises.'
              : 'You have worked through every resource for your current weaknesses.'}
          </p>
        ) : (
          <ol className="recs">
            {data.recommendations.map((r) => (
              <Recommendation key={r.resource.id} r={r} />
            ))}
          </ol>
        )}
      </div>

      {data.transfer.length > 0 && <Transfer items={data.transfer} />}

      <div className="card">
        <h2>Your weaknesses</h2>
        {data.needs.length === 0 ? (
          <p className="muted">No mistakes or blunders in your recent analysed games.</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Weakness</th>
                <th>Recent games</th>
                <th>Pattern?</th>
              </tr>
            </thead>
            <tbody>
              {data.needs.map((n) => (
                <tr key={n.key}>
                  <td>{n.label}</td>
                  <td>
                    {n.gamesWith} of {n.ofGames}
                  </td>
                  <td>{n.persistent ? 'Recurring' : 'Isolated so far'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Catalogue resources={data.catalogue} statuses={data.statuses} />
    </section>
  );
}

function StatusButtons({ id, status }: { id: string; status: ResourceStatus | null }) {
  const qc = useQueryClient();
  const set = useMutation({
    mutationFn: (s: ResourceStatus | null) => api.setResourceStatus(id, s),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['pathways'] });
      void qc.invalidateQueries({ queryKey: ['training'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
  return (
    <span className="row">
      {(['started', 'completed', 'not_useful'] as const).map((s) => (
        <button
          key={s}
          className={`button ${status === s ? '' : 'secondary'}`}
          aria-pressed={status === s}
          disabled={set.isPending}
          onClick={() => set.mutate(status === s ? null : s)}
        >
          {STATUS[s]}
        </button>
      ))}
      {set.data && set.data.exercisesQueued > 0 && (
        <span role="status">
          {set.data.exercisesQueued} related exercises are due now in{' '}
          <Link to="/training">Training</Link>.
        </span>
      )}
      {set.isError && <span className="error">{set.error.message}</span>}
    </span>
  );
}

function Recommendation({ r }: { r: RecommendationDto }) {
  return (
    <li className="rec">
      <p>
        <strong>{r.need.label}</strong>
      </p>
      <p>{r.struggling}</p>
      <p>
        <strong>{r.resource.type === 'video' ? 'Watch:' : 'Start with:'}</strong>{' '}
        <ResourceLink r={r.resource} />{' '}
        <span className="muted">
          · {r.resource.type} · {r.resource.difficulty}
        </span>
      </p>
      <p>
        <strong>Why this:</strong> {r.resource.why}
      </p>
      <p>
        <strong>What to learn:</strong> {r.resource.learn}
      </p>
      {r.practice && (
        <p>
          <strong>Then practise:</strong> <ResourceLink r={r.practice} />{' '}
          <span className="muted">· {r.practice.type}</span>
        </p>
      )}
      <p>
        <strong>In your own games:</strong> {r.practiseNext}{' '}
        {r.exercisesAvailable > 0 && <Link to="/training">Open Training</Link>}
      </p>
      <StatusButtons id={r.resource.id} status={r.status} />
    </li>
  );
}

/** Did finishing a resource change the games that followed? */
function Transfer({ items }: { items: TransferDto[] }) {
  return (
    <div className="card">
      <h2>Did it help?</h2>
      <p className="muted">
        Completing a lesson is not the same as learning it. This compares how often the weakness
        appeared in your games before and after you finished each resource.
      </p>
      <table className="table">
        <thead>
          <tr>
            <th>Resource</th>
            <th>Before</th>
            <th>After</th>
            <th>Exercises since</th>
          </tr>
        </thead>
        <tbody>
          {items.map((t) => (
            <tr key={t.resource.id}>
              <td>
                <ResourceLink r={t.resource} />
                <div className="muted">completed {formatDate(t.completedAt)}</div>
              </td>
              <td>
                {pct(t.before.rate)} <span className="muted">of {t.before.games} games</span>
              </td>
              <td>
                {t.after.games < 3 ? (
                  <span className="muted">
                    {t.after.games} game{t.after.games === 1 ? '' : 's'} so far; need 3
                  </span>
                ) : (
                  <>
                    {pct(t.after.rate)} <span className="muted">of {t.after.games} games</span>
                  </>
                )}
              </td>
              <td>
                {t.exercisesAfter.attempts
                  ? `${pct(t.exercisesAfter.accuracy)} of ${t.exercisesAfter.attempts}`
                  : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Catalogue({
  resources,
  statuses,
}: {
  resources: ResourceFile[];
  statuses: Record<string, ResourceStatus>;
}) {
  return (
    <div className="card">
      <h2>All resources</h2>
      <table className="table">
        <thead>
          <tr>
            <th>Resource</th>
            <th>Topic</th>
            <th>Level</th>
            <th>Source</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {resources.map((r) => (
            <tr key={r.id}>
              <td>
                <ResourceLink r={r} />
              </td>
              <td>{r.subtopic ?? r.topic}</td>
              <td>{r.difficulty}</td>
              <td>
                {r.source === 'official' ? 'Lichess' : (r.author ?? 'Community')}
                {r.lastVerified && (
                  <div className="muted">
                    {VERIFIED[r.verifiedBy ?? 'fetch']} {formatDate(r.lastVerified)}
                  </div>
                )}
              </td>
              <td>{statuses[r.id] ? STATUS[statuses[r.id]!] : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
