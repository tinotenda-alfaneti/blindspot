import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';

/** A single status dot; the wording is in its tooltip and accessible label. */
export function SystemStatus() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['readiness'],
    queryFn: api.readiness,
    refetchInterval: 15_000,
  });

  const [tone, label] = isPending
    ? ['pending', 'Checking server…']
    : isError
      ? ['bad', 'API unreachable']
      : data.status === 'ready'
        ? ['ok', 'API healthy · database ready']
        : ['bad', 'API up · database unavailable'];
  return <span className={`status-dot ${tone}`} role="img" aria-label={label} title={label} />;
}
