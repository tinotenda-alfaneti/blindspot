import { SystemStatus } from './SystemStatus';

export function DashboardPage() {
  return (
    <section>
      <h1>Dashboard</h1>
      <SystemStatus />
      <p className="muted">Import a game to get started.</p>
    </section>
  );
}
