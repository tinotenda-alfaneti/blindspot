import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { BrandMark, Icon, type IconName } from './Icon';
import { LinePlayerProvider } from './LinePlayer';

interface NavItem {
  to: string;
  label: string;
  icon: IconName;
}

const groups: { title: string | null; items: NavItem[] }[] = [
  {
    title: null,
    items: [
      { to: '/', label: 'Home', icon: 'home' },
      { to: '/plan', label: 'Plan', icon: 'plan' },
    ],
  },
  { title: 'Review', items: [{ to: '/games', label: 'Games', icon: 'games' }] },
  {
    title: 'Train',
    items: [
      { to: '/training', label: 'Exercises', icon: 'training' },
      { to: '/puzzles', label: 'Puzzles', icon: 'puzzle' },
      { to: '/cctv', label: 'CCTV', icon: 'cctv' },
      { to: '/playout', label: 'Play it out', icon: 'flag' },
      { to: '/repertoire', label: 'Repertoire', icon: 'repertoire' },
    ],
  },
  {
    title: 'Learn',
    items: [
      { to: '/study', label: 'Guess the move', icon: 'study' },
      { to: '/learn', label: 'Resources', icon: 'learn' },
      { to: '/progress', label: 'Progress', icon: 'progress' },
    ],
  },
];

function Brand() {
  return (
    <Link to="/" className="brand" aria-label="ChessLab home">
      <BrandMark />
      <span>
        Chess<em>Lab</em>
      </span>
    </Link>
  );
}

function NavItemLink({ item }: { item: NavItem }) {
  return (
    <NavLink
      to={item.to}
      end={item.to === '/'}
      className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
    >
      <Icon name={item.icon} />
      {item.label}
    </NavLink>
  );
}

export function Layout() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();

  return (
    <div className="app">
      <header className="topbar">
        <Brand />
        <button
          className="icon-button"
          aria-label="Open menu"
          aria-expanded={open}
          onClick={() => setOpen(true)}
        >
          <Icon name="menu" />
        </button>
      </header>
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <nav
        className={`sidebar${open ? ' open' : ''}`}
        aria-label="Main"
        onClick={(e) => {
          if ((e.target as HTMLElement).closest('a')) setOpen(false);
        }}
      >
        <Brand />
        {groups.map((g, i) => (
          <div key={i}>
            {g.title && <div className="nav-group">{g.title}</div>}
            {g.items.map((item) => (
              <NavItemLink key={item.to} item={item} />
            ))}
          </div>
        ))}
        <div className="sidebar-foot">
          <NavItemLink item={{ to: '/settings', label: 'Settings', icon: 'settings' }} />
        </div>
      </nav>
      <LinePlayerProvider>
        <main className="main" key={pathname}>
          <Outlet />
        </main>
      </LinePlayerProvider>
    </div>
  );
}
