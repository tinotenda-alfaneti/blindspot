import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { api } from '../../lib/api';
import { formatDate, outcomeFor } from '../../lib/format';

export function GamePage() {
  const { id = '' } = useParams();
  const {
    data: g,
    isPending,
    isError,
    error,
  } = useQuery({
    queryKey: ['game', id],
    queryFn: () => api.game(id),
  });

  if (isPending) return <p className="muted">Loading…</p>;
  if (isError) return <p className="error">{error.message}</p>;

  const moves = g.positions.slice(1);
  const pairs: { no: number; white?: string; black?: string }[] = [];
  const firstBlack = g.positions[0]?.fen.split(' ')[1] === 'b';
  moves.forEach((p, i) => {
    const idx = i + (firstBlack ? 1 : 0);
    const no = Math.floor(idx / 2) + 1;
    if (idx % 2 === 0) pairs.push({ no, white: p.moveSan ?? '' });
    else if (pairs.length && pairs[pairs.length - 1]!.no === no)
      pairs[pairs.length - 1]!.black = p.moveSan ?? '';
    else pairs.push({ no, white: '…', black: p.moveSan ?? '' });
  });

  return (
    <section>
      <p>
        <Link to="/games">← Games</Link>
      </p>
      <h1>
        {g.white} vs {g.black} <span className="muted">{g.result}</span>
      </h1>
      <p className="muted">
        {formatDate(g.playedAt)} · {g.opening ?? g.eco ?? 'Unknown opening'} ·{' '}
        {g.timeControl ?? '—'} · {outcomeFor(g)}
      </p>
      <div className="card">
        <h2>Moves</h2>
        <ol className="moves">
          {pairs.map((p) => (
            <li key={p.no}>
              <span className="muted">{p.no}.</span> {p.white} {p.black}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
