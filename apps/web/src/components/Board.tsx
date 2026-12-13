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
}

/** Thin React wrapper around chessground; legality comes from chessops. */
export function Board({
  fen,
  orientation = 'white',
  interactive = false,
  lastMove,
  onMove,
}: BoardProps) {
  const el = useRef<HTMLDivElement>(null);
  const cg = useRef<Api | null>(null);
  const onMoveRef = useRef(onMove);
  useEffect(() => {
    onMoveRef.current = onMove;
  });

  const pos = useMemo(() => {
    try {
      return positionFromFen(fen);
    } catch {
      return null;
    }
  }, [fen]);

  useEffect(() => {
    if (!el.current) return;
    cg.current = Chessground(el.current, { animation: { duration: 150 } });
    return () => cg.current?.destroy();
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
  }, [fen, orientation, interactive, lastMove, pos]);

  return (
    <div className="board-wrap">
      <div ref={el} className="board" />
    </div>
  );
}
