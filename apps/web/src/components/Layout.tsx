import { NavLink, Outlet } from 'react-router';

const links = [
  { to: '/', label: 'Dashboard' },
  { to: '/games', label: 'Games' },
  { to: '/training', label: 'Training' },
  { to: '/cctv', label: 'CCTV' },
  { to: '/repertoire', label: 'Repertoire' },
  { to: '/academy', label: 'Academy' },
  { to: '/learn', label: 'Learn' },
  { to: '/progress', label: 'Progress' },
  { to: '/settings', label: 'Settings' },
];

export function Layout() {
  return (
    <div className="app">
      <nav className="nav">
        <span className="brand">ChessLab</span>
        {links.map((l) => (
          <NavLink key={l.to} to={l.to} end={l.to === '/'}>
            {l.label}
          </NavLink>
        ))}
      </nav>
      <main className="main">
        <Outlet />
      </main>
    </div>
  );
}
