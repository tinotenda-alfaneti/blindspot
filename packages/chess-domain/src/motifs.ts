import { attacks, between, kingAttacks } from 'chessops/attacks';
import type { Chess } from 'chessops/chess';
import { makeSanAndPlay } from 'chessops/san';
import type { Piece, Role, Square } from 'chessops/types';
import { makeSquare, opposite, parseSquare, squareRank } from 'chessops/util';
import { attackersTo, PIECE_VALUE, see } from './material.js';
import { fenOf, positionFromFen, type Side } from './position.js';
import { parseUciMove } from './uci.js';

/**
 * Names the tactic in an engine line from what happens on the board, move by move. Every
 * detector needs concrete evidence (the pinned piece is then won, the deflected defender
 * really left its post, ...). When none fits, the result is null: the tactic stays unnamed
 * rather than guessed.
 */

export const MOTIFS = [
  'back_rank_mate',
  'smothered_mate',
  'double_check',
  'discovered_check',
  'overloaded',
  'removing_defender',
  'attraction',
  'deflection',
  'interference',
  'clearance',
  'discovered_attack',
  'fork',
  'skewer',
  'pin',
  'trapped_piece',
  'promotion',
] as const;
export type Motif = (typeof MOTIFS)[number];

export interface MotifHit {
  motif: Motif;
  /** SAN of the move where the tactic happens. */
  san: string;
  /** Index of that move in the line (0 = first move). */
  index: number;
  /** Pieces involved, for the explanation. Roles are the opponent's unless noted. */
  detail: {
    /** Fork targets, or the two pieces an overloaded defender guards. */
    targets?: Role[];
    /** The pinned / skewered-front / trapped / lured / deflected piece. */
    piece?: Role;
    /** The piece behind a pin or skewer, or the piece a defender guarded. */
    behind?: Role;
    /** The attacking side's piece that moved (discovered attacks) or follows up (clearance). */
    mover?: Role;
    /** Square of `piece`. */
    square?: string;
  };
}

interface Step {
  before: Chess;
  after: Chess;
  uci: string;
  san: string;
  from: Square;
  to: Square;
  piece: Piece;
  captured: Piece | undefined;
}

const value = (r: Role) => (r === 'king' ? 100 : PIECE_VALUE[r]);
const SLIDERS: Role[] = ['bishop', 'rook', 'queen'];

function replay(fen: string, pv: string[], max: number): Step[] {
  const pos = positionFromFen(fen);
  const steps: Step[] = [];
  for (const uci of pv.slice(0, max)) {
    const move = parseUciMove(pos, uci);
    const from = parseSquare(uci.slice(0, 2));
    const to = parseSquare(uci.slice(2, 4));
    if (!move || from === undefined || to === undefined) break;
    const piece = pos.board.get(from);
    if (!piece) break;
    const before = pos.clone();
    const captured = pos.board.get(to);
    const san = makeSanAndPlay(pos, move);
    steps.push({
      before,
      after: pos.clone(),
      uci,
      san,
      from,
      to,
      piece,
      captured: captured && captured.color !== piece.color ? captured : undefined,
    });
  }
  return steps;
}

/**
 * Does the attacker capture the piece now on `sq` within the steps from `start`? Follows
 * the piece if it moves. Returns the capturing step's index, or -1.
 */
function wonLater(steps: Step[], start: number, sq: Square, attacker: Side): number {
  let cur = sq;
  for (let j = start; j < steps.length; j++) {
    const s = steps[j]!;
    if (s.piece.color === attacker) {
      if (s.to === cur && s.captured) return j;
    } else if (s.from === cur) cur = s.to;
  }
  return -1;
}

/** Enemy pieces on the far side of `through` from `from`, nearest first (one at most). */
function behind(pos: Chess, from: Square, through: Square): Square | undefined {
  const occ = pos.board.occupied;
  let best: Square | undefined;
  for (const sq of occ) {
    if (sq === from || sq === through) continue;
    if (!between(from, sq).has(through)) continue;
    // Nothing between `through` and `sq`.
    if (between(through, sq).intersect(occ).nonEmpty()) continue;
    best = sq;
  }
  return best;
}

const attacked = (pos: Chess, sq: Square, by: Side) =>
  attackersTo(pos.board, sq, by, pos.board.occupied).nonEmpty();

const roleAt = (pos: Chess, sq: Square) => pos.board.getRole(sq)!;

// ---------- Mates ----------

function matePattern(steps: Step[], attacker: Side): MotifHit | null {
  const i = steps.findIndex((s) => s.piece.color === attacker && s.after.isCheckmate());
  if (i < 0) return null;
  const s = steps[i]!;
  const pos = s.after;
  const defender = opposite(attacker);
  const king = pos.board.kingOf(defender);
  if (king === undefined) return null;
  const around = kingAttacks(king);
  const own = pos.board[defender];
  const checkers = pos.ctx().checkers;
  if (s.piece.role === 'knight' && around.diff(own).isEmpty() && checkers.size() === 1)
    return { motif: 'smothered_mate', san: s.san, index: i, detail: {} };
  const backRank = defender === 'white' ? 0 : 7;
  const forward = defender === 'white' ? 1 : 6;
  const checker = checkers.first();
  if (
    checker !== undefined &&
    squareRank(king) === backRank &&
    squareRank(checker) === backRank &&
    ['rook', 'queen'].includes(roleAt(pos, checker))
  ) {
    const escape = [...around].filter((sq) => squareRank(sq) === forward);
    if (escape.length > 0 && escape.every((sq) => own.has(sq)))
      return { motif: 'back_rank_mate', san: s.san, index: i, detail: {} };
  }
  return null;
}

// ---------- One move of the attacker ----------

function checks(steps: Step[], i: number): MotifHit | null {
  const s = steps[i]!;
  const checkers = s.after.ctx().checkers;
  if (checkers.size() >= 2)
    return { motif: 'double_check', san: s.san, index: i, detail: { mover: s.piece.role } };
  if (checkers.nonEmpty() && !checkers.has(s.to))
    return { motif: 'discovered_check', san: s.san, index: i, detail: { mover: s.piece.role } };
  return null;
}

/** Tactics against defenders: they need the reply and the follow-up (steps i+1, i+2). */
function defenderTactics(steps: Step[], i: number, attacker: Side): MotifHit | null {
  const s = steps[i]!;
  const reply = steps[i + 1];
  const next = steps[i + 2];
  if (!reply || !next) return null;
  const enemy = opposite(attacker);
  const hit = (motif: Motif, detail: MotifHit['detail']): MotifHit => ({
    motif,
    san: s.san,
    index: i,
    detail,
  });
  const nextWins = next.captured !== undefined || next.after.isCheckmate();
  const guarded = (p: Piece, from: Square, pos: Chess, t: Square) =>
    attacks(p, from, pos.board.occupied).has(t);

  // Overloaded: the defender recaptures on one square and so drops the other.
  if (
    s.captured &&
    reply.to === s.to &&
    next.captured &&
    next.to !== s.to &&
    guarded(reply.piece, reply.from, s.before, s.to) &&
    guarded(reply.piece, reply.from, s.before, next.to)
  )
    return hit('overloaded', {
      piece: reply.piece.role,
      targets: [s.captured.role, next.captured.role],
    });

  // Removing the defender: capture the piece that guarded something, then take that.
  if (s.captured && s.captured.role !== 'king') {
    const guards = attacks(s.captured, s.to, s.before.board.occupied).intersect(
      s.before.board[enemy],
    );
    for (const t of guards) {
      if (t === s.to || roleAt(s.before, t) === 'king') continue;
      if (!attacked(s.before, t, attacker)) continue;
      const j = wonLater(steps, i + 1, t, attacker);
      if (j > i && j <= i + 4)
        return hit('removing_defender', { piece: s.captured.role, behind: roleAt(s.before, t) });
    }
  }

  if (reply.piece.color !== enemy) return null;
  const bait = reply.to === s.to && reply.captured !== undefined;

  // Attraction (decoy): a sacrifice lures the king or queen onto a square where it is then hit.
  if (
    bait &&
    (reply.piece.role === 'king' || reply.piece.role === 'queen') &&
    value(s.piece.role) > value(s.captured?.role ?? 'pawn') + 1
  ) {
    const lured = s.to;
    const hitsIt =
      next.after.isCheckmate() ||
      attacks(next.piece, next.to, next.after.board.occupied).has(lured) ||
      next.after.ctx().checkers.nonEmpty();
    const exploited = next.after.isCheckmate() || wonLater(steps, i + 2, lured, attacker) > 0;
    if (hitsIt && (exploited || forkAt(steps, i + 2)?.detail.targets?.length))
      return hit('attraction', { piece: reply.piece.role, square: makeSquare(lured) });
  }

  // Deflection: a forcing move drags a defender away from what it guarded, which then falls.
  const forcing = s.after.isCheck() || s.captured !== undefined || bait;
  // (Not when the defender simply moved onto the square that is then taken.)
  if (forcing && nextWins && next.to !== s.to && next.to !== reply.to && reply.from !== s.to) {
    const t = next.to;
    const wasGuarding = guarded(reply.piece, reply.from, s.after, t);
    const stillGuards = guarded(reply.piece, reply.to, reply.after, t);
    if (wasGuarding && !stillGuards)
      return hit('deflection', {
        piece: reply.piece.role,
        behind: next.captured?.role,
      });
  }

  // Interference: a piece lands between a defender and what it guards.
  for (const d of s.before.board[enemy]) {
    const p = s.before.board.get(d)!;
    if (!SLIDERS.includes(p.role)) continue;
    const t = next.to;
    if (!nextWins || t === reply.to || !between(d, t).has(s.to)) continue;
    if (guarded(p, d, s.before, t) && !guarded(p, d, s.after, t) && reply.from !== d)
      return hit('interference', { piece: p.role, behind: next.captured?.role });
  }

  // Clearance: the move empties a square that another piece then lands on. (Opening a
  // line that attacks at once is a discovered attack, checked separately.)
  if (
    (s.after.isCheck() || s.captured !== undefined) &&
    next.piece.color === attacker &&
    next.from !== s.to &&
    next.to === s.from &&
    (nextWins || next.after.isCheck())
  )
    return hit('clearance', { mover: next.piece.role });

  return null;
}

function discoveredAttack(steps: Step[], i: number, attacker: Side): MotifHit | null {
  const s = steps[i]!;
  const enemy = opposite(attacker);
  for (const src of s.after.board[attacker]) {
    if (src === s.to) continue;
    const p = s.after.board.get(src)!;
    if (!SLIDERS.includes(p.role)) continue;
    const now = attacks(p, src, s.after.board.occupied).intersect(s.after.board[enemy]);
    for (const t of now) {
      const role = roleAt(s.after, t);
      if (role === 'king' || value(role) < 3) continue;
      if (!between(src, t).has(s.from)) continue;
      const threat = s.captured !== undefined || s.after.isCheck() || value(role) > value(p.role);
      if (threat || wonLater(steps, i + 1, t, attacker) > 0)
        return {
          motif: 'discovered_attack',
          san: s.san,
          index: i,
          detail: { piece: role, mover: s.piece.role },
        };
    }
  }
  return null;
}

/** The moved piece attacks two or more worthwhile targets. */
function forkAt(steps: Step[], i: number): MotifHit | null {
  const s = steps[i];
  if (!s) return null;
  const enemy = opposite(s.piece.color);
  const targets: Role[] = [];
  for (const sq of attacks(s.piece, s.to, s.after.board.occupied).intersect(s.after.board[enemy])) {
    const role = roleAt(s.after, sq);
    if (
      role === 'king' ||
      value(role) > value(s.piece.role) ||
      see(s.after.board, sq, s.piece.color) > 0
    )
      targets.push(role);
  }
  if (targets.length < 2 || !(targets.includes('king') || targets.some((t) => t !== 'pawn')))
    return null;
  return { motif: 'fork', san: s.san, index: i, detail: { targets } };
}

function skewer(steps: Step[], i: number, attacker: Side): MotifHit | null {
  const s = steps[i]!;
  if (!SLIDERS.includes(s.piece.role)) return null;
  const enemy = opposite(attacker);
  const reply = steps[i + 1];
  if (!reply) return null;
  for (const y of attacks(s.piece, s.to, s.after.board.occupied).intersect(s.after.board[enemy])) {
    const x = behind(s.after, s.to, y);
    if (x === undefined || s.after.board.getColor(x) !== enemy) continue;
    const front = roleAt(s.after, y);
    const back = roleAt(s.after, x);
    if (value(front) <= value(back) || reply.from !== y) continue;
    if (wonLater(steps, i + 2, x, attacker) > 0)
      return {
        motif: 'skewer',
        san: s.san,
        index: i,
        detail: { piece: front, behind: back, square: makeSquare(x) },
      };
  }
  return null;
}

/** A pin made or used by this move: the pinned piece is then won. */
function pin(steps: Step[], i: number, attacker: Side): MotifHit | null {
  const s = steps[i]!;
  const pos = s.after;
  const enemy = opposite(attacker);
  const movedHits = attacks(s.piece, s.to, pos.board.occupied);
  for (const src of pos.board[attacker]) {
    const p = pos.board.get(src)!;
    if (!SLIDERS.includes(p.role)) continue;
    for (const x of attacks(p, src, pos.board.occupied).intersect(pos.board[enemy])) {
      const y = behind(pos, src, x);
      if (y === undefined || pos.board.getColor(y) !== enemy) continue;
      const pinned = roleAt(pos, x);
      const back = roleAt(pos, y);
      if (pinned === 'king' || value(back) <= value(pinned)) continue;
      if (src !== s.to && !movedHits.has(x)) continue;
      if (wonLater(steps, i + 1, x, attacker) > 0)
        return {
          motif: 'pin',
          san: s.san,
          index: i,
          detail: { piece: pinned, behind: back, square: makeSquare(x) },
        };
    }
  }
  return null;
}

/** A piece attacked with every escape square covered, and then won. */
function trapped(steps: Step[], i: number, attacker: Side): MotifHit | null {
  const s = steps[i]!;
  const pos = s.after;
  const enemy = opposite(attacker);
  const movedHits = attacks(s.piece, s.to, pos.board.occupied);
  for (const x of pos.board[enemy]) {
    const role = roleAt(pos, x);
    if (role === 'king' || value(role) < 3 || !movedHits.has(x)) continue;
    const occ = pos.board.occupied.without(x);
    const escapes = [...pos.dests(x)].filter((d) =>
      attackersTo(pos.board, d, attacker, occ).isEmpty(),
    );
    if (escapes.length === 0 && wonLater(steps, i + 1, x, attacker) > 0)
      return {
        motif: 'trapped_piece',
        san: s.san,
        index: i,
        detail: { piece: role, square: makeSquare(x) },
      };
  }
  return null;
}

/**
 * The tactic in `pv` (UCI, from `fen`) for `attacker`, the side whose combination it is.
 * Looks at the attacker's moves within the first `plies` plies; the earliest named idea wins.
 */
export function findMotif(
  fen: string,
  pv: string[],
  attacker: Side,
  plies = 10,
  { matesOnly = false }: { matesOnly?: boolean } = {},
): MotifHit | null {
  const steps = replay(fen, pv, plies);
  if (steps.length === 0) return null;
  const mate = matePattern(steps, attacker);
  if (mate || matesOnly) return mate;
  for (let i = 0; i < steps.length; i++) {
    if (steps[i]!.piece.color !== attacker) continue;
    const found =
      checks(steps, i) ??
      defenderTactics(steps, i, attacker) ??
      discoveredAttack(steps, i, attacker) ??
      forkAt(steps, i) ??
      skewer(steps, i, attacker) ??
      pin(steps, i, attacker) ??
      trapped(steps, i, attacker);
    if (found) return found;
  }
  const promo = steps.findIndex((s) => s.piece.color === attacker && s.uci.length === 5);
  if (promo >= 0) return { motif: 'promotion', san: steps[promo]!.san, index: promo, detail: {} };
  return null;
}

/** "a pin", "an overloaded defender", ... for sentences. */
export const MOTIF_NAMES: Record<Motif, string> = {
  back_rank_mate: 'a back-rank mate',
  smothered_mate: 'a smothered mate',
  double_check: 'a double check',
  discovered_check: 'a discovered check',
  overloaded: 'an overloaded defender',
  removing_defender: 'a capture of the defender',
  attraction: 'an attraction (decoy)',
  deflection: 'a deflection',
  interference: 'an interference',
  clearance: 'a clearance',
  discovered_attack: 'a discovered attack',
  fork: 'a fork',
  skewer: 'a skewer',
  pin: 'a pin',
  trapped_piece: 'a trapped piece',
  promotion: 'a pawn promotion',
};

/** "Pin", "Discovered attack", "Overloaded defender": the name on its own, for a label. */
export function motifLabel(m: string | null | undefined): string | null {
  if (!m || !(m in MOTIF_NAMES)) return null;
  const name = MOTIF_NAMES[m as Motif].replace(/^an? /, '');
  return name[0]!.toUpperCase() + name.slice(1);
}

const list = (rs: Role[]) => {
  const names = rs.map((r) => `the ${r}`);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]!;
};

/** What the tactic does, in a few words, from its detail. "a pin: the knight can't ..." */
export function describeMotif(h: MotifHit): string {
  const d = h.detail;
  const name = MOTIF_NAMES[h.motif];
  switch (h.motif) {
    case 'fork':
      return d.targets ? `${name}, attacking ${list(d.targets)} at once` : name;
    case 'pin':
      return d.piece && d.behind
        ? `${name}: the ${d.piece} can't move without exposing the ${d.behind}`
        : name;
    case 'skewer':
      return d.piece && d.behind
        ? `${name}: the ${d.piece} has to move and the ${d.behind} behind it is lost`
        : name;
    case 'discovered_attack':
      return d.mover && d.piece
        ? `${name}: moving the ${d.mover} opens an attack on the ${d.piece}`
        : name;
    case 'discovered_check':
      return d.mover ? `${name}: moving the ${d.mover} uncovers check` : name;
    case 'double_check':
      return `${name}: two pieces give check, so only the king can move`;
    case 'removing_defender':
      return d.piece && d.behind
        ? `${name}: it takes the ${d.piece} that guarded the ${d.behind}`
        : name;
    case 'deflection':
      return d.piece
        ? `${name}: it drags the ${d.piece} away from ${d.behind ? `guarding the ${d.behind}` : 'its defensive job'}`
        : name;
    case 'attraction':
      return d.piece && d.square
        ? `${name}: a sacrifice lures the ${d.piece} to ${d.square}, where it gets hit`
        : name;
    case 'overloaded':
      return d.piece && d.targets
        ? `${name}: the ${d.piece} can't guard both ${list(d.targets)}`
        : name;
    case 'interference':
      return d.piece
        ? `${name}: a piece cuts the ${d.piece} off from ${d.behind ? `guarding the ${d.behind}` : 'what it guarded'}`
        : name;
    case 'clearance':
      return d.mover ? `${name}: it clears the way for the ${d.mover}` : name;
    case 'trapped_piece':
      return d.piece ? `${name}: the ${d.piece} has no safe square` : name;
    case 'back_rank_mate':
      return `${name}: the king is shut in by its own pawns`;
    case 'smothered_mate':
      return `${name}: the king is hemmed in by its own pieces and a knight mates`;
    case 'promotion':
      return name;
  }
}

/** Convenience for tests and callers holding a FEN after some moves. */
export const fenAfter = (fen: string, pv: string[]): string => {
  const pos = positionFromFen(fen);
  for (const uci of pv) {
    const m = parseUciMove(pos, uci);
    if (!m) break;
    pos.play(m);
  }
  return fenOf(pos);
};
