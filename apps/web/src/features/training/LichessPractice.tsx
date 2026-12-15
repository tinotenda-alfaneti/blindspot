import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { categoryLabel } from '../../lib/labels';

/**
 * Lichess puzzle themes for the mistakes your recent games show. These are plain links: you open
 * them yourself, and Blindspot never contacts Lichess.
 */
export function LichessPractice() {
  const { data } = useQuery({ queryKey: ['training', 'lichess'], queryFn: api.lichessPractice });
  if (!data) return null;
  return (
    <div className="card lichess-practice">
      <h2>Practise on Lichess</h2>
      {data.groups.length === 0 ? (
        <p className="muted">
          {data.games === 0
            ? 'Analyse a few games and puzzle themes for your mistakes show up here.'
            : 'No repeated mistakes in your recent games. Mixed puzzles on Lichess are a good use of the time.'}
        </p>
      ) : (
        <>
          <p className="muted small">
            Puzzle themes for the mistakes in your last {data.games} game
            {data.games === 1 ? '' : 's'}. Each link opens Lichess puzzles on that theme.
          </p>
          <ul className="plain practice-list">
            {data.groups.map((g) => (
              <li key={g.category}>
                <span>
                  <strong>{categoryLabel(g.category)}</strong>{' '}
                  <span className="muted">
                    {g.count} time{g.count === 1 ? '' : 's'}
                  </span>
                </span>
                <span className="chips">
                  {g.themes.map((t) => (
                    <a
                      key={t.theme}
                      className="chip link"
                      href={t.url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {t.label} ↗
                    </a>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
