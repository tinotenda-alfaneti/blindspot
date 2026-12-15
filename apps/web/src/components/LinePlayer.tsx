import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { replaySan } from '@blindspot/chess-domain';
import { Board } from './Board';
import { Icon } from './Icon';

export interface LineSpec {
  /** Position the line starts from. */
  fen: string;
  /** Moves in SAN. */
  san: string[];
  title: string;
  orientation?: 'white' | 'black';
}

const OpenLine = createContext<((line: LineSpec) => void) | null>(null);

/** Hosts one floating line player for the whole app. */
export function LinePlayerProvider({ children }: { children: ReactNode }) {
  const [line, setLine] = useState<{ spec: LineSpec; id: number } | null>(null);
  const open = useMemo(() => (spec: LineSpec) => setLine({ spec, id: Date.now() }), []);
  return (
    <OpenLine.Provider value={open}>
      {children}
      {line &&
        createPortal(
          <LinePlayer key={line.id} line={line.spec} onClose={() => setLine(null)} />,
          document.body,
        )}
    </OpenLine.Provider>
  );
}

/** Small "play" button that opens a line in the floating player. */
export function PlayLineButton({ line, label = 'Play' }: { line: LineSpec; label?: string }) {
  const open = useContext(OpenLine);
  if (!open || line.san.length === 0) return null;
  return (
    <button
      type="button"
      className="play-line"
      onClick={() => open(line)}
      aria-label={`${label}: ${line.san.join(' ')}`}
      title="Play this line move by move"
    >
      <Icon name="play" size={13} />
      {label}
    </button>
  );
}

/** Move number prefix for the k-th move of a line starting at `fen` ("12." or "12…"). */
function numberFor(fen: string, k: number): string | null {
  const parts = fen.split(' ');
  const blackFirst = parts[1] === 'b';
  const full = Number(parts[5]) || 1;
  const ply = k + (blackFirst ? 1 : 0);
  const n = full + Math.floor(ply / 2);
  if (ply % 2 === 0) return `${n}.`;
  return k === 0 ? `${n}…` : null;
}

export function LinePlayer({ line, onClose }: { line: LineSpec; onClose: () => void }) {
  const steps = useMemo(() => replaySan(line.fen, line.san), [line]);
  const last = steps.length;
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(true);
  const atEnd = i >= last;

  // Autoplay: one move per second, starting shortly after opening.
  useEffect(() => {
    if (!playing || atEnd) return;
    const t = setTimeout(() => setI((x) => x + 1), i === 0 ? 600 : 1000);
    return () => clearTimeout(t);
  }, [playing, atEnd, i]);

  const go = (n: number) => {
    setPlaying(false);
    setI(Math.max(0, Math.min(last, n)));
  };
  const toggle = () => {
    if (atEnd) {
      setI(0);
      setPlaying(true);
    } else setPlaying((p) => !p);
  };

  // While open, the arrow keys drive this line (not the page underneath).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const actions: Record<string, () => void> = {
        ArrowLeft: () => go(i - 1),
        ArrowRight: () => go(i + 1),
        Home: () => go(0),
        End: () => go(last),
        Escape: onClose,
        ' ': toggle,
      };
      const f = actions[e.key];
      if (!f) return;
      e.preventDefault();
      e.stopPropagation();
      f();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  const fen = i === 0 ? line.fen : steps[i - 1]!.fen;
  const uci = i === 0 ? null : steps[i - 1]!.uci;
  const lastMove: [string, string] | null = uci ? [uci.slice(0, 2), uci.slice(2, 4)] : null;

  return (
    <div className="line-player" role="dialog" aria-label={line.title}>
      <div className="lp-head">
        <strong>{line.title}</strong>
        <button className="lp-close" onClick={onClose} aria-label="Close line player">
          <Icon name="close" size={16} />
        </button>
      </div>
      <Board fen={fen} orientation={line.orientation ?? 'white'} lastMove={lastMove} />
      <div className="lp-moves">
        {steps.map((s, k) => (
          <span key={k}>
            {numberFor(line.fen, k) && <span className="muted">{numberFor(line.fen, k)}</span>}
            <button className={`move ${k + 1 === i ? 'active' : ''}`} onClick={() => go(k + 1)}>
              {s.san}
            </button>
          </span>
        ))}
      </div>
      <div className="lp-controls">
        <button className="button secondary" onClick={() => go(0)} aria-label="Line start">
          <Icon name="first" size={16} />
        </button>
        <button className="button secondary" onClick={() => go(i - 1)} aria-label="Line back">
          <Icon name="prev" size={16} />
        </button>
        <button
          className="button"
          onClick={toggle}
          aria-label={playing && !atEnd ? 'Pause' : 'Play'}
        >
          <Icon name={playing && !atEnd ? 'pause' : 'play'} size={16} />
        </button>
        <button className="button secondary" onClick={() => go(i + 1)} aria-label="Line forward">
          <Icon name="next" size={16} />
        </button>
        <button className="button secondary" onClick={() => go(last)} aria-label="Line end">
          <Icon name="last" size={16} />
        </button>
      </div>
    </div>
  );
}
