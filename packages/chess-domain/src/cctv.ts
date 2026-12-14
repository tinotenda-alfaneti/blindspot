/**
 * Chess CCTV: the player's pre-move routine, in this order:
 *   C  Checks        every check you have (forcing moves first),
 *   C  Captures      every capture, and whether it wins, trades or loses material,
 *   T  Threats       quiet moves that threaten to win material or mate next move,
 *   V  Vulnerabilities  the move you choose leaves nothing hanging and allows no mate or fork.
 * Everything here is worked out from the board alone (no engine), so the first three steps
 * can be checked the moment they are answered.
 */
import type { Position } from 'chessops/chess';
import { makeSanAndPlay } from 'chessops/san';
import type { Move, NormalMove, Role } from 'chessops/types';
import { makeSquare, opposite } from 'chessops/util';
import { detectFork, isStrongFork } from './classify.js';
import { hangingPieces, PIECE_VALUE, see, type HangingPiece } from './material.js';
import { fenOf, positionFromFen } from './position.js';
import { parseUciMove, toUci } from './uci.js';

export interface SanMove {
  uci: string;
  san: string;
}

export interface CctvCapture extends SanMove {
  /** The piece taken. */
  role: Role;
  /** Material won after the best recapture (static exchange); negative when it loses. */
  gain: number;
  verdict: 'wins' | 'even' | 'loses';
}

export interface CctvThreat extends SanMove {
  /** A mate next move, or material the move would win if ignored. */
  kind: 'mate' | 'material';
  /** The piece it attacks (material threats). */
  target: Role | null;
  square: string | null;
  gain: number;
}

export interface CctvFacts {
  checks: SanMove[];
  captures: CctvCapture[];
  threats: CctvThreat[];
}

interface Legal {
  move: NormalMove;
  uci: string;
  san: string;
  after: Position;
}

/** Every legal move with its SAN and the position after it (promotions to a queen). */
function legalMoves(pos: Position): Legal[] {
  const out: Legal[] = [];
  const seen = new Set<string>();
  for (const [from, dests] of pos.allDests()) {
    for (const to of dests) {
      const role = pos.board.getRole(from);
      const lastRank = to >> 3 === 0 || to >> 3 === 7;
      const move: NormalMove = {
        from,
        to,
        promotion: role === 'pawn' && lastRank ? 'queen' : undefined,
      };
      const uci = toUci(pos, move);
      if (seen.has(uci)) continue; // castling can appear as king-to-g1 and king-to-rook
      seen.add(uci);
      const after = pos.clone();
      const san = makeSanAndPlay(after, move);
      out.push({ move, uci, san, after });
    }
  }
  return out;
}

const capturedRole = (pos: Position, m: Move): Role | null => {
  if (!('from' in m)) return null;
  const target = pos.board.get(m.to);
  if (target && target.color !== pos.turn) return target.role;
  // En passant: a pawn moving diagonally to the empty ep square.
  if (pos.board.getRole(m.from) === 'pawn' && pos.epSquare === m.to) return 'pawn';
  return null;
};

/** Gains the side to move could make by capturing each enemy piece right now. */
function captureGains(pos: Position): Map<number, number> {
  const out = new Map<number, number>();
  for (const sq of pos.board[opposite(pos.turn)]) {
    if (pos.board.getRole(sq) === 'king') continue;
    out.set(sq, see(pos.board, sq, pos.turn));
  }
  return out;
}

/**
 * The same position with the other side to move: "what if they ignored my move?". Only used
 * after a quiet move that gives no check, so the side that just moved is never left in check.
 */
function passed(pos: Position): Position {
  const probe = pos.clone();
  probe.turn = opposite(pos.turn);
  probe.epSquare = undefined;
  return probe;
}

/** Checks, captures and threats available to the side to move. */
export function cctvFacts(fen: string): CctvFacts {
  const pos = positionFromFen(fen);
  const moves = legalMoves(pos);
  const checks: SanMove[] = [];
  const captures: CctvCapture[] = [];
  const threats: CctvThreat[] = [];
  const before = captureGains(pos);

  for (const m of moves) {
    const isCheck = m.after.isCheck();
    const role = capturedRole(pos, m.move);
    if (isCheck) checks.push({ uci: m.uci, san: m.san });
    if (role) {
      // What the opponent wins back on that square, if anything.
      const back = see(m.after.board, m.move.to, m.after.turn);
      const gain = PIECE_VALUE[role] - back;
      captures.push({
        uci: m.uci,
        san: m.san,
        role,
        gain,
        verdict: gain > 0 ? 'wins' : gain === 0 ? 'even' : 'loses',
      });
    }
    if (isCheck || role) continue;

    // Quiet move: what would it win if the opponent ignored it?
    const probe = passed(m.after);
    const mate = legalMoves(probe).find((r) => r.after.isCheckmate());
    if (mate) {
      threats.push({ uci: m.uci, san: m.san, kind: 'mate', target: null, square: null, gain: 100 });
      continue;
    }
    let best: { sq: number; gain: number } | null = null;
    for (const [sq, gain] of captureGains(probe)) {
      // Only targets the move newly makes winnable count.
      const old = before.get(sq) ?? 0;
      if (gain >= 1 && gain > old && (!best || gain > best.gain)) best = { sq, gain };
    }
    if (best) {
      threats.push({
        uci: m.uci,
        san: m.san,
        kind: 'material',
        target: probe.board.getRole(best.sq) ?? null,
        square: makeSquare(best.sq),
        gain: best.gain,
      });
    }
  }
  captures.sort((a, b) => b.gain - a.gain);
  threats.sort((a, b) => b.gain - a.gain);
  return { checks, captures, threats };
}

export interface CctvFork extends SanMove {
  targets: Role[];
}

export interface Vulnerabilities {
  /** True when the move leaves nothing to win, and allows no mate in one and no fork. */
  safe: boolean;
  /** Your pieces the opponent can win (static exchange), most valuable first. */
  hanging: HangingPiece[];
  /** Opponent moves that mate at once. */
  mates: SanMove[];
  /** Opponent forks that hit the king or two pieces and can't just be taken. */
  forks: CctvFork[];
  /** Opponent checks to look at (not a vulnerability on their own). */
  checks: SanMove[];
}

/** What the player's move allows. Null if the move is illegal. */
export function vulnerabilitiesAfter(fen: string, uci: string): Vulnerabilities | null {
  const pos = positionFromFen(fen);
  const move = parseUciMove(pos, uci);
  if (!move || !('from' in move)) return null;
  const me = pos.turn;
  const taken = capturedRole(pos, move);
  const after = pos.clone();
  after.play(move);

  // A piece that captured and can be recaptured is a trade, not a loss: count the net.
  const hanging = hangingPieces(after.board, me)
    .map((h) =>
      taken && h.square === makeSquare(move.to) ? { ...h, gain: h.gain - PIECE_VALUE[taken] } : h,
    )
    .filter((h) => h.gain >= 1)
    .sort((a, b) => b.gain - a.gain);

  const replies = after.isEnd() ? [] : legalMoves(after);
  const mates = replies
    .filter((r) => r.after.isCheckmate())
    .map((r) => ({ uci: r.uci, san: r.san }));
  const checks = replies.filter((r) => r.after.isCheck()).map((r) => ({ uci: r.uci, san: r.san }));
  const fenAfter = fenOf(after);
  const forks: CctvFork[] = [];
  for (const r of replies) {
    const targets = detectFork(fenAfter, r.uci);
    if (!targets || !isStrongFork(targets)) continue;
    // A fork by a piece you can simply take is no fork.
    const forker = makeSquare(r.move.to);
    if (hangingPieces(r.after.board, opposite(me)).some((h) => h.square === forker)) continue;
    forks.push({ uci: r.uci, san: r.san, targets });
  }
  return {
    safe: hanging.length === 0 && mates.length === 0 && forks.length === 0,
    hanging,
    mates,
    forks,
    checks,
  };
}

export interface CctvAnswer {
  /** Moves the player listed for each step (UCI). */
  checks: string[];
  captures: string[];
  threats: string[];
  /** The move they chose, and what they think it allows. */
  move: string;
  claimsSafe: boolean;
  /** Their own pieces they think the move leaves vulnerable. */
  vulnerable: string[];
}

export interface CctvListResult {
  /** Listed and right. */
  found: string[];
  /** Real ones not listed. */
  missed: string[];
  /** Listed but not one of these. */
  wrong: string[];
  ok: boolean;
}

export interface CctvGrade {
  checks: CctvListResult;
  captures: CctvListResult;
  threats: CctvListResult;
  /** The chosen move had no vulnerabilities. */
  safeMove: boolean;
  /** The player's own verdict on the move matched the board. */
  vulnAware: boolean;
  vulnerabilities: Vulnerabilities;
  moveSan: string;
}

export class IllegalCctvMove extends Error {}

function normalise(fen: string, uci: string): string {
  const pos = positionFromFen(fen);
  const m = parseUciMove(pos, uci);
  if (!m) throw new IllegalCctvMove(`Not a legal move: ${uci}`);
  return toUci(pos, m);
}

function compare(listed: string[], truth: string[], required: string[]): CctvListResult {
  const set = new Set(listed);
  const found = truth.filter((u) => set.has(u));
  const missed = truth.filter((u) => !set.has(u));
  const wrong = [...set].filter((u) => !truth.includes(u));
  return { found, missed, wrong, ok: wrong.length === 0 && required.every((u) => set.has(u)) };
}

export type CctvListStep = 'checks' | 'captures' | 'threats';

/**
 * Grade one listing step. Checks: all of them, nothing else. Captures: every capture that wins
 * or trades (losing ones are optional), nothing else. Threats: the strongest threat (when there
 * is one), and nothing that isn't a threat.
 */
export function gradeCctvList(
  fen: string,
  facts: CctvFacts,
  step: CctvListStep,
  listed: string[],
): CctvListResult {
  const moves = [...new Set(listed.map((u) => normalise(fen, u)))];
  if (step === 'checks') {
    const all = facts.checks.map((m) => m.uci);
    return compare(moves, all, all);
  }
  if (step === 'captures') {
    return compare(
      moves,
      facts.captures.map((m) => m.uci),
      facts.captures.filter((c) => c.verdict !== 'loses').map((c) => c.uci),
    );
  }
  const r = compare(
    moves,
    facts.threats.map((m) => m.uci),
    [],
  );
  const top = facts.threats[0];
  const strongest = top ? facts.threats.filter((t) => t.gain === top.gain).map((t) => t.uci) : [];
  r.ok =
    r.wrong.length === 0 && (strongest.length === 0 || strongest.some((u) => moves.includes(u)));
  return r;
}

/**
 * Grade one CCTV run: the three listing steps (see gradeCctvList), then Vulnerabilities: the move
 * is safe, and the player's own verdict matched (said safe when it was, or named the main piece
 * left hanging).
 */
export function gradeCctv(fen: string, facts: CctvFacts, a: CctvAnswer): CctvGrade {
  const move = normalise(fen, a.move);
  const v = vulnerabilitiesAfter(fen, move)!;
  const mainHanging = v.hanging[0]?.square;
  const vulnAware = v.safe
    ? a.claimsSafe
    : !a.claimsSafe && (mainHanging === undefined || a.vulnerable.includes(mainHanging));
  const pos = positionFromFen(fen);
  const moveSan = makeSanAndPlay(pos.clone(), parseUciMove(pos, move)!);
  return {
    checks: gradeCctvList(fen, facts, 'checks', a.checks),
    captures: gradeCctvList(fen, facts, 'captures', a.captures),
    threats: gradeCctvList(fen, facts, 'threats', a.threats),
    safeMove: v.safe,
    vulnAware,
    vulnerabilities: v,
    moveSan,
  };
}

export type CctvLetter = 'checks' | 'captures' | 'threats' | 'vulnerabilities';
export const CCTV_LETTERS: CctvLetter[] = ['checks', 'captures', 'threats', 'vulnerabilities'];

/**
 * Which CCTV step a mistake from a game shows was skipped. Missed chances are put under the
 * kind of move that was missed (a check, a capture or a quiet threat); anything your move
 * allowed is a vulnerability. Endgame technique, plans and slipped wins are not CCTV failures.
 */
export function cctvLetter(category: string, bestSan: string): CctvLetter | null {
  const kindOfMove = (): CctvLetter =>
    /[+#]/.test(bestSan) ? 'checks' : bestSan.includes('x') ? 'captures' : 'threats';
  switch (category) {
    case 'missed_mate':
    case 'missed_tactic':
      return kindOfMove();
    case 'missed_capture':
    case 'missed_trade':
      return 'captures';
    case 'missed_threat':
    case 'hanging_piece':
    case 'allowed_tactic':
    case 'allowed_mate':
    case 'king_safety':
      return 'vulnerabilities';
    default:
      return null;
  }
}
