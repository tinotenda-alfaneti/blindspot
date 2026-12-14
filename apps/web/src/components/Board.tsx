import { useEffect, useMemo, useRef } from 'react';
import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Key } from 'chessground/types';
import { chessgroundDests } from 'chessops/compat';
import { parseSquare } from 'chessops/util';
import { positionFromFen } from '@chesslab/chess-domain';
import 'chessground/assets/chessground.base.css';
import 'chessground/assets/chessground.brown.css';
import 'chessground/assets/chessground.cburnett.css';

export interface BoardProps {
  fen: string;
  orientation?: 'white' | 'black';
  /** When true, the side to move can make a move, reported as UCI. */
  interactive?: boolean;
  lastMove?: [string, string] | null;
  onMove?: (uci: string) => void;
  /** Squares to highlight (e.g. pieces the player has marked). */
  marked?: string[];
  /** A square to highlight as a hint (e.g. the piece to move). */
  hint?: string | null;
  /** Called with the square name whenever a square is clicked. */
  onSquareClick?: (square: string) => void;
}

/** Thin React wrapper around chessground; legality comes from chessops. */
export function Board({
  fen,
  orientation = 'white',
  interactive = false,
  lastMove,
  onMove,
  marked,
  hint,
  onSquareClick,
}: BoardProps) {
  const el = useRef<HTMLDivElement>(null);
  const cg = useRef<Api | null>(null);
  const onMoveRef = useRef(onMove);
  const onClickRef = useRef(onSquareClick);
  useEffect(() => {
    onMoveRef.current = onMove;
    onClickRef.current = onSquareClick;
  });
  const markedKey = (marked ?? []).join(',');

  const pos = useMemo(() => {
    try {
      return positionFromFen(fen);
    } catch {
      return null;
    }
  }, [fen]);

  useEffect(() => {
    if (!el.current) return;
    cg.current = Chessground(el.current, {
      animation: { duration: 150 },
      events: { select: (key) => onClickRef.current?.(key) },
    });
    // Chessground measures the board once. Re-measure when its size changes, and when an
    // animation around it ends (a scale or slide-in would otherwise leave pieces and
    // highlights off their squares).
    const board = el.current;
    const redraw = () => cg.current?.redrawAll();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(redraw);
    ro?.observe(board);
    const onAnimationEnd = (e: AnimationEvent) => {
      if (e.target instanceof Node && e.target.contains(board)) redraw();
    };
    document.addEventListener('animationend', onAnimationEnd);
    return () => {
      ro?.disconnect();
      document.removeEventListener('animationend', onAnimationEnd);
      cg.current?.destroy();
    };
  }, []);

  useEffect(() => {
    if (!cg.current || !pos) return;
    const turn = pos.turn;
    cg.current.set({
      fen,
      orientation,
      turnColor: turn,
      check: pos.isCheck() ? turn : false,
      lastMove: (lastMove as Key[] | null | undefined) ?? undefined,
      highlight: {
        custom: new Map([
          ...(markedKey ? markedKey.split(',') : []).map((k) => [k as Key, 'marked'] as const),
          ...(hint ? [[hint as Key, 'hint'] as const] : []),
        ]),
      },
      movable: {
        free: false,
        color: interactive ? turn : undefined,
        dests: interactive ? (chessgroundDests(pos) as Map<Key, Key[]>) : new Map(),
        showDests: true,
        events: {
          after: (orig, dest) => {
            const sq = parseSquare(orig);
            const piece = sq === undefined ? undefined : pos.board.get(sq);
            const promotes = piece?.role === 'pawn' && (dest[1] === '8' || dest[1] === '1');
            // Promotion defaults to a queen (under-promotion is rarely the lesson here).
            onMoveRef.current?.(`${orig}${dest}${promotes ? 'q' : ''}`);
          },
        },
      },
    });
  }, [fen, orientation, interactive, lastMove, pos, markedKey, hint]);

  return (
    <div className="board-wrap">
      <div ref={el} className="board" />
    </div>
  );
}
