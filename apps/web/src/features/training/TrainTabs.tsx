import { NavLink } from 'react-router';

/** Training has two drills: positions from your own games, and the CCTV routine. */
export function TrainTabs() {
  return (
    <nav className="segmented" aria-label="Training">
      <NavLink to="/training" end className={({ isActive }) => (isActive ? 'active' : '')}>
        Your positions
      </NavLink>
      <NavLink to="/cctv" className={({ isActive }) => (isActive ? 'active' : '')}>
        CCTV drill
      </NavLink>
    </nav>
  );
}
