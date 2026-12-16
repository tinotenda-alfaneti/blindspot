import { attacks } from 'chessops/attacks';
import type { Chess } from 'chessops/chess';
import { makeSanAndPlay } from 'chessops/san';
import type { Role } from 'chessops/types';
import { makeSquare, opposite, parseSquare, squareFile, squareRank } from 'chessops/util';
import type { Board } from 'chessops/board';
import type { EngineLine } from './engine.js';
import { hangingPieces, materialBalance, PIECE_VALUE, see } from './material.js';
import { gamePhase } from './phase.js';
import { findMotif, type Motif, type MotifHit } from './motifs.js';
import { fenOf, positionFromFen, type Side } from './position.js';
import { parseUciMove } from './uci.js';

/**
 * Version of the mistake rules below. Bump it when they change: the worker re-reviews
 * stored analyses from their saved engine lines (no new engine run).
 */
export const CLASSIFIER_VERSION = 8;

export type Severity = 'inaccuracy' | 'mistake' | 'blunder';

export type MistakeCategory =
  | 'missed_mate'
  | 'allowed_mate'
  | 'missed_threat'
  | 'hanging_piece'
  | 'missed_capture'
  | 'missed_tactic'
  | 'missed_win'
  | 'allowed_tactic'
  | 'missed_trade'
  | 'endgame_technique'
  | 'king_safety'
  | 'unclassified';

export type Evidence =
  | { kind: 'missed_mate'; mateIn: number; motif?: Motif | null; motifSan?: string | null }
  | {
      kind: 'allowed_mate';
      mateIn: number;
      line: string[];
      motif?: Motif | null;
      motifSan?: string | null;
    }
  | {
      kind: 'missed_threat';
      piece: Role;
      square: string;
      attacker: Role;
      attackerSquare: string;
      createdByLastMove: boolean;
      replySan: string;
      gain: number;
    }
  | {
      kind: 'hanging_piece';
      piece: Role;
      square: string;
      movedPiece: boolean;
      replySan: string;
      gain: number;
    }
  | { kind: 'missed_capture'; piece: Role; square: string; gain: number }
  | {
      kind: 'missed_tactic';
      /** The tactic, named from the board (see motifs.ts); null when no rule fits. */
      motif: Motif | null;
      detail?: MotifHit['detail'];
      /** SAN of the forking move (may come later in the line than the first move). */
      motifSan: string | null;
      targets: Role[];
      gain: number;
    }
  | { kind: 'missed_win' }
  | {
      kind: 'allowed_tactic';
      motif?: Motif | null;
      detail?: MotifHit['detail'];
      /** SAN of the opponent's forking move, when the tactic is a fork. */
      motifSan: string | null;
      targets: Role[];
      /** Material the opponent's line wins (pawns). */
      gain: number;
      line: string[];
    }
  | { kind: 'missed_trade'; piece: Role; square: string; winning: boolean }
  | {
      kind: 'endgame_technique';
      /** What the ending turned on, from the board: advanced passed pawns, or the piece the best move used. */
      theme: 'passed_pawn' | 'rook' | 'king' | null;
    }
  | {
      kind: 'king_safety';
      /** A pawn in front of the king moved, or the king itself walked out, with the enemy queen on. */
      reason: 'pawn_shield' | 'king_walk';
      square: string;
    }
  | { kind: 'unclassified' };

export interface MoveContext {
  mover: Side;
  fenBefore: string;
  playedUci: string;
  /** Engine lines for fenBefore, White's point of view, best first. */
  before: EngineLine[];
  /** Engine lines for the position after the played move (empty when terminal). */
  after: EngineLine[];
  afterTerminal: 'checkmate' | 'stalemate' | null;
  /** Position before the opponent's previous move, to tell whether that move created a threat. */
  fenPrev?: string | null;
  /** SAN of the opponent's previous move. */
  prevMoveSan?: string | null;
}

export interface MoveAssessment {
  severity: Severity;
  category: MistakeCategory;
  /** Win chances (0–100) for the mover before and after the move. */
  winBefore: number;
  winAfter: number;
  playedSan: string;
  bestUci: string;
  bestSan: string;
  /** Engine's best line from fenBefore, in SAN (first moves only). */
  bestLine: string[];
  /** Engine's line after the played move, in SAN. */
  replyLine: string[];
  prevMoveSan: string | null;
  evidence: Evidence;
}

/** Lichess' win-percentage model: maps centipawns to winning chances (0–100). */
export function winPercentFromCp(cp: number): number {
  const clamped = Math.max(-1000, Math.min(1000, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

/** Winning chances for `side` from a White-POV line. */
export function lineWin(line: EngineLine, side: Side): number {
  const sign = side === 'white' ? 1 : -1;
  if (line.mate !== null) {
    if (line.mate === 0) return 50;
    return line.mate * sign > 0 ? 100 : 0;
  }
  return winPercentFromCp((line.cp ?? 0) * sign);
}

/** Mate distance for `side` (positive: side mates; negative: side gets mated), or null. */
export function mateFor(line: EngineLine | undefined, side: Side): number | null {
  if (!line || line.mate === null) return null;
  return line.mate * (side === 'white' ? 1 : -1);
}

export function severityFor(drop: number): Severity | null {
  if (drop >= 30) return 'blunder';
  if (drop >= 20) return 'mistake';
  if (drop >= 10) return 'inaccuracy';
  return null;
}

const SEVERITY_RANK: Record<Severity, number> = { inaccuracy: 1, mistake: 2, blunder: 3 };
const atLeast = (s: Severity | null, min: Severity): Severity =>
  s && SEVERITY_RANK[s] >= SEVERITY_RANK[min] ? s : min;

/** Convert a UCI line to SAN, stopping at the first illegal move. */
export function sanLine(fen: string, pv: string[], max = 8): string[] {
  const pos = positionFromFen(fen);
  const out: string[] = [];
  for (const uci of pv.slice(0, max)) {
    const move = parseUciMove(pos, uci);
    if (!move) break;
    out.push(makeSanAndPlay(pos, move));
  }
  return out;
}

function play(fen: string, uci: string): Chess | null {
  const pos = positionFromFen(fen);
  const move = parseUciMove(pos, uci);
  if (!move) return null;
  pos.play(move);
  return pos;
}

/**
 * Material `side` gains along the first plies of a line. If the window ends on a
 * capture, the opponent's best recapture (static exchange) is subtracted.
 */
export function lineMaterialSwing(fen: string, pv: string[], side: Side, plies = 6): number {
  const pos = positionFromFen(fen);
  const start = materialBalance(pos.board, side);
  let lastTo: number | null = null;
  for (const uci of pv.slice(0, plies)) {
    const move = parseUciMove(pos, uci);
    if (!move) break;
    const to = parseSquare(uci.slice(2, 4));
    const isCapture = to !== undefined && pos.board.has(to);
    pos.play(move);
    lastTo = isCapture && to !== undefined ? to : null;
  }
  let end = materialBalance(pos.board, side);
  if (lastTo !== null) {
    const capturer = pos.board.getColor(lastTo)!;
    const recapture = see(pos.board, lastTo, opposite(capturer));
    end += capturer === side ? -recapture : recapture;
  }
  return end - start;
}

/** If `uci` lands a piece that attacks two or more worthwhile targets, return them. */
export function detectFork(fen: string, uci: string): Role[] | null {
  const pos = play(fen, uci);
  if (!pos) return null;
  const to = parseSquare(uci.slice(2, 4));
  if (to === undefined) return null;
  const piece = pos.board.get(to);
  if (!piece) return null;
  const enemy = opposite(piece.color);
  const targets: Role[] = [];
  for (const sq of attacks(piece, to, pos.board.occupied).intersect(pos.board[enemy])) {
    const role = pos.board.getRole(sq)!;
    const worthwhile =
      role === 'king' ||
      PIECE_VALUE[role] > PIECE_VALUE[piece.role] ||
      see(pos.board, sq, piece.color) > 0;
    if (worthwhile) targets.push(role);
  }
  return targets.length >= 2 ? targets : null;
}

/** A fork worth teaching: it hits the king, or at least two pieces (not just pawns). */
export const isStrongFork = (targets: Role[]): boolean =>
  targets.includes('king') || targets.filter((t) => t !== 'pawn').length >= 2;

/**
 * First fork by the side to move among its first three moves of a line. With
 * `strongOnly`, forks that mostly hit pawns are skipped.
 */
export function findForkInLine(
  fen: string,
  pv: string[],
  strongOnly = false,
): { san: string; targets: Role[] } | null {
  const pos = positionFromFen(fen);
  for (let i = 0; i < Math.min(pv.length, 5); i++) {
    const move = parseUciMove(pos, pv[i]!);
    if (!move) return null;
    if (i % 2 === 0) {
      const targets = detectFork(fenOf(pos), pv[i]!);
      if (targets && (!strongOnly || isStrongFork(targets)))
        return { san: makeSanAndPlay(pos, move), targets };
    }
    pos.play(move);
  }
  return null;
}

/** Passed pawns that have reached their fifth rank or beyond (relative to their side). */
export function advancedPassedPawns(board: Board): { square: string; color: Side }[] {
  const out: { square: string; color: Side }[] = [];
  for (const color of ['white', 'black'] as const) {
    const enemyPawns = [...board.pawn.intersect(board[opposite(color)])];
    for (const sq of board.pawn.intersect(board[color])) {
      const file = squareFile(sq);
      const rank = squareRank(sq);
      const relRank = color === 'white' ? rank : 7 - rank;
      if (relRank < 4) continue;
      const blocked = enemyPawns.some((e) => {
        const ahead = color === 'white' ? squareRank(e) > rank : squareRank(e) < rank;
        return ahead && Math.abs(squareFile(e) - file) <= 1;
      });
      if (!blocked) out.push({ square: makeSquare(sq), color });
    }
  }
  return out;
}

const captureTarget = (pos: Chess, uci: string): { square: string; role: Role } | null => {
  const to = parseSquare(uci.slice(2, 4));
  if (to === undefined) return null;
  const role = pos.board.getRole(to);
  return role && pos.board.getColor(to) !== pos.turn ? { square: makeSquare(to), role } : null;
};

/**
 * Assess one of the player's moves against the engine. Returns null when the move
 * was fine. Categories are only assigned when board evidence supports them;
 * otherwise the mistake is `unclassified` rather than guessed.
 */
export function assessMove(ctx: MoveContext): MoveAssessment | null {
  const best = ctx.before[0];
  if (!best || best.pv.length === 0 || best.pv[0] === ctx.playedUci) return null;
  const { mover } = ctx;

  const afterPos = play(ctx.fenBefore, ctx.playedUci);
  if (!afterPos) return null;
  const fenAfter = fenOf(afterPos);

  const winBefore = lineWin(best, mover);
  let winAfter: number;
  if (ctx.afterTerminal === 'checkmate') winAfter = 100;
  else if (ctx.afterTerminal === 'stalemate') winAfter = 50;
  else if (ctx.after[0]) winAfter = lineWin(ctx.after[0], mover);
  else return null;

  // Another engine line nearly as good as the best counts as fine.
  const playedLine = ctx.before.find((l) => l.pv[0] === ctx.playedUci);
  if (playedLine && winBefore - lineWin(playedLine, mover) < 5) return null;

  const mateBefore = mateFor(best, mover);
  const mateAfterMover = mateFor(ctx.after[0], mover);
  let severity = severityFor(winBefore - winAfter);
  const lostMate =
    mateBefore !== null &&
    mateBefore > 0 &&
    ctx.afterTerminal !== 'checkmate' &&
    !(mateAfterMover && mateAfterMover > 0);
  if (lostMate && mateBefore <= 3)
    severity = atLeast(severity, winAfter < 90 ? 'mistake' : 'inaccuracy');
  if (!severity) return null;

  const playedSan = sanLine(ctx.fenBefore, [ctx.playedUci], 1)[0] ?? ctx.playedUci;
  const bestLine = sanLine(ctx.fenBefore, best.pv);
  const reply = ctx.after[0];
  const replyLine = reply ? sanLine(fenAfter, reply.pv) : [];
  const base = {
    severity,
    winBefore: round1(winBefore),
    winAfter: round1(winAfter),
    playedSan,
    bestUci: best.pv[0]!,
    bestSan: bestLine[0] ?? best.pv[0]!,
    bestLine,
    replyLine,
    prevMoveSan: ctx.prevMoveSan ?? null,
  };
  const result = (category: MistakeCategory, evidence: Evidence): MoveAssessment => ({
    ...base,
    category,
    evidence,
  });

  // 1. Allowed a forced mate.
  const opponentMate = mateAfterMover !== null && mateAfterMover < 0 ? -mateAfterMover : null;
  const mateWasComing = mateBefore !== null && mateBefore < 0;
  if (opponentMate !== null && opponentMate <= 5 && !mateWasComing) {
    const m = reply
      ? findMotif(fenAfter, reply.pv, opposite(mover), 10, { matesOnly: true })
      : null;
    return result('allowed_mate', {
      kind: 'allowed_mate',
      mateIn: opponentMate,
      line: replyLine,
      motif: m?.motif ?? null,
      motifSan: m?.san ?? null,
    });
  }

  // 2. Missed a forced mate.
  if (lostMate) {
    const m = findMotif(ctx.fenBefore, best.pv, mover, 10, { matesOnly: true });
    return result('missed_mate', {
      kind: 'missed_mate',
      mateIn: mateBefore,
      motif: m?.motif ?? null,
      motifSan: m?.san ?? null,
    });
  }

  const beforePos = positionFromFen(ctx.fenBefore);
  const replyUci = reply?.pv[0];
  const replyCapture = replyUci ? captureTarget(afterPos, replyUci) : null;
  const replySan = replyLine[0] ?? '';

  if (replyUci && replyCapture) {
    // 3. Missed threat: the piece the engine now takes was already attackable before the move.
    const threats = hangingPieces(beforePos.board, mover);
    const threat = threats.find(
      (t) => t.square === replyCapture.square && t.role === replyCapture.role,
    );
    const stillThere =
      beforePos.board.getRole(parseSquare(replyCapture.square)!) === replyCapture.role;
    if (threat && stillThere) {
      const createdByLastMove = ctx.fenPrev
        ? !hangingPieces(positionFromFen(ctx.fenPrev).board, mover).some(
            (t) => t.square === threat.square,
          )
        : false;
      const from = parseSquare(replyUci.slice(0, 2))!;
      return result('missed_threat', {
        kind: 'missed_threat',
        piece: threat.role,
        square: threat.square,
        attacker: afterPos.board.getRole(from) ?? 'pawn',
        attackerSquare: makeSquare(from),
        createdByLastMove,
        replySan,
        gain: threat.gain,
      });
    }

    // 4. Hanging piece: the move left (or put) a piece where it can be won.
    const hangingAfter = hangingPieces(afterPos.board, mover).find(
      (h) => h.square === replyCapture.square,
    );
    if (hangingAfter) {
      const playedTo = ctx.playedUci.slice(2, 4);
      const movedPiece = playedTo === hangingAfter.square;
      const capturedByPlayed = movedPiece
        ? (captureTarget(beforePos, ctx.playedUci)?.role ?? null)
        : null;
      const net = hangingAfter.gain - (capturedByPlayed ? PIECE_VALUE[capturedByPlayed] : 0);
      if (net >= 1) {
        return result('hanging_piece', {
          kind: 'hanging_piece',
          piece: hangingAfter.role,
          square: hangingAfter.square,
          movedPiece,
          replySan,
          gain: net,
        });
      }
    }
  }

  const serious = severity !== 'inaccuracy';
  const bestSwing = lineMaterialSwing(ctx.fenBefore, best.pv, mover);

  // 6. Missed a capture that simply wins material.
  const bestCapture = captureTarget(beforePos, best.pv[0]!);
  let captureGain = 0;
  if (bestCapture) {
    const afterBest = play(ctx.fenBefore, best.pv[0]!);
    const to = parseSquare(best.pv[0]!.slice(2, 4))!;
    const gain = afterBest
      ? PIECE_VALUE[bestCapture.role] - see(afterBest.board, to, opposite(mover))
      : 0;
    captureGain = gain;
    if (gain >= 1) {
      return result('missed_capture', {
        kind: 'missed_capture',
        piece: bestCapture.role,
        square: bestCapture.square,
        gain,
      });
    }
  }

  // 7. Missed tactic: the best line wins material by force (looking further ahead for
  // bigger mistakes), or starts with a strong fork.
  const swing = serious ? lineMaterialSwing(ctx.fenBefore, best.pv, mover, 10) : bestSwing;
  const strongFork = serious ? findForkInLine(ctx.fenBefore, best.pv, true) : null;
  if (swing >= 2 || strongFork) {
    const fork = strongFork ?? findForkInLine(ctx.fenBefore, best.pv);
    const hit = findMotif(ctx.fenBefore, best.pv, mover, serious ? 10 : 6);
    return result('missed_tactic', {
      kind: 'missed_tactic',
      motif: hit?.motif ?? (fork ? 'fork' : null),
      motifSan: hit?.san ?? fork?.san ?? null,
      targets: hit?.detail.targets ?? fork?.targets ?? [],
      detail: hit?.detail,
      gain: Math.max(0, swing),
    });
  }

  // 7b. Allowed a tactic: after the move, the opponent's best line wins material or
  // starts with a strong fork, and the best move didn't lose that material anyway.
  if (reply && swing > -2) {
    const opponent = opposite(mover);
    // Look as far ahead as for missed tactics: pawn forks and pins often win material a few moves later.
    const oppSwing = lineMaterialSwing(fenAfter, reply.pv, opponent, serious ? 10 : 6);
    const oppFork = findForkInLine(fenAfter, reply.pv, true);
    if (oppSwing >= 2 || (oppFork && serious)) {
      const hit = findMotif(fenAfter, reply.pv, opponent, serious ? 10 : 6);
      return result('allowed_tactic', {
        kind: 'allowed_tactic',
        motif: hit?.motif ?? (oppFork ? 'fork' : null),
        detail: hit?.detail,
        motifSan: hit?.san ?? oppFork?.san ?? null,
        targets: hit?.detail.targets ?? oppFork?.targets ?? [],
        gain: Math.max(0, oppSwing),
        line: replyLine,
      });
    }
  }

  // 8. Missed trade: the best move was an even capture and the player didn't trade.
  if (serious && bestCapture && captureGain >= 0 && !captureTarget(beforePos, ctx.playedUci)) {
    return result('missed_trade', {
      kind: 'missed_trade',
      piece: bestCapture.role,
      square: bestCapture.square,
      winning: winBefore >= 60,
    });
  }

  // 9. Let a winning position slip.
  if (winBefore >= 75 && winAfter <= 60) return result('missed_win', { kind: 'missed_win' });

  if (serious) {
    const phase = gamePhase(ctx.fenBefore);
    const movedRole = beforePos.board.getRole(parseSquare(ctx.playedUci.slice(0, 2))!);
    const bestRole = beforePos.board.getRole(parseSquare(best.pv[0]!.slice(0, 2))!);

    const enemyQueen = beforePos.board.queen.intersect(beforePos.board[opposite(mover)]).nonEmpty();

    // 10. Endgame technique: no material reason, so the ending itself was misplayed.
    // (King activity is only the lesson once the queens are off.)
    if (phase === 'endgame') {
      const theme =
        advancedPassedPawns(beforePos.board).length > 0
          ? 'passed_pawn'
          : bestRole === 'rook'
            ? 'rook'
            : bestRole === 'king' && !enemyQueen
              ? 'king'
              : null;
      return result('endgame_technique', { kind: 'endgame_technique', theme });
    }

    // 11. King safety: with the enemy queen on, a pawn in front of the king moved
    // (not a capture), or the king walked out on its own.
    const king = beforePos.board.kingOf(mover);
    const from = parseSquare(ctx.playedUci.slice(0, 2))!;
    const isCapture = captureTarget(beforePos, ctx.playedUci) !== null;
    if (enemyQueen && king !== undefined && !isCapture) {
      const kingFile = squareFile(king);
      const relRank = (sq: number) => (mover === 'white' ? squareRank(sq) : 7 - squareRank(sq));
      // Castled (or uncastled) king: the pawns on the files beside it. An uncastled king
      // on d/e is only loosened by the f-pawn (f3/f6 opens the diagonal to it).
      const shieldFiles = kingFile >= 5 ? [5, 6, 7] : kingFile <= 2 ? [0, 1, 2] : [5];
      if (
        movedRole === 'pawn' &&
        shieldFiles.includes(squareFile(from)) &&
        relRank(from) <= 2 &&
        relRank(king) === 0
      ) {
        return result('king_safety', {
          kind: 'king_safety',
          reason: 'pawn_shield',
          square: makeSquare(from),
        });
      }
      const to = parseSquare(ctx.playedUci.slice(2, 4))!;
      const castling = movedRole === 'king' && Math.abs(squareFile(from) - squareFile(to)) >= 2;
      if (movedRole === 'king' && !castling) {
        return result('king_safety', {
          kind: 'king_safety',
          reason: 'king_walk',
          square: ctx.playedUci.slice(2, 4),
        });
      }
    }
  }

  // Small drops with no concrete reason are noise at club level: don't report them.
  if (!serious) return null;
  return result('unclassified', { kind: 'unclassified' });
}

const round1 = (n: number) => Math.round(n * 10) / 10;
