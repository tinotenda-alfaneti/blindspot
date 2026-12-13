import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';

export function SystemStatus() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['readiness'],
    queryFn: api.readiness,
    refetchInterval: 15_000,
  });

  if (isPending) return <p className="status">Checking server…</p>;
  if (isError) return <p className="status status-bad">API unreachable</p>;
  return data.status === 'ready' ? (
    <p className="status status-ok">API healthy · database ready</p>
  ) : (
    <p className="status status-bad">API up · database unavailable</p>
  );
}
