import { makeSanAndPlay } from 'chessops/san';
import { fenOf, positionFromFen, type Side } from './position.js';
import { parseUciMove, toUci } from './uci.js';
import type { PuzzleStep } from './puzzle.js';

/**
 * Puzzles from the Lichess puzzle database (CC0). Each row's FEN is the position before
 * the opponent's move; the first move in `moves` is that move and the rest is the solution.
 * Pure functions: the server checks each step so the solution is never sent early.
 */

export interface LichessPuzzleRow {
  id: string;
  fen: string;
  moves: string[];
  rating: number;
  ratingDev: number;
  popularity: number;
  plays: number;
  themes: string[];
  gameUrl: string;
  openingTags: string[];
}

/** Parse one CSV line of lichess_db_puzzle.csv; null for the header or a malformed line. */
export function parsePuzzleCsvLine(line: string): LichessPuzzleRow | null {
  const f = line.trim().split(',');
  if (f.length < 9 || f[0] === 'PuzzleId') return null;
  const [id, fen, moves, rating, dev, pop, plays, themes, url, tags] = f;
  const n = (s: string | undefined) => Number.parseInt(s ?? '', 10);
  if (!id || !fen || !moves || Number.isNaN(n(rating))) return null;
  const words = (s: string | undefined) => (s ? s.split(' ').filter(Boolean) : []);
  return {
    id,
    fen,
    moves: words(moves),
    rating: n(rating),
    ratingDev: n(dev) || 0,
    popularity: n(pop) || 0,
    plays: n(plays) || 0,
    themes: words(themes),
    gameUrl: url ?? '',
    openingTags: words(tags),
  };
}

export interface PuzzleStart {
  /** Position the player solves from (after the opponent's first move). */
  fen: string;
  /** The opponent's move that sets the puzzle up. */
  lastMove: string;
  /** Player, opponent, player, … ending on a player move. */
  solution: string[];
  side: Side;
}

export function puzzleStart(fen: string, moves: string[]): PuzzleStart {
  const pos = positionFromFen(fen);
  const first = moves[0];
  const move = first ? parseUciMove(pos, first) : undefined;
  if (!first || !move) throw new Error('Puzzle has no legal first move');
  pos.play(move);
  return { fen: fenOf(pos), lastMove: first, solution: moves.slice(1), side: pos.turn };
}

/**
 * Check the player's moves so far against a fixed solution. As on Lichess, any move that
 * gives checkmate also solves it.
 */
export function checkLinePuzzle(
  fen: string,
  solution: string[],
  playerMoves: string[],
): PuzzleStep {
  if (playerMoves.length === 0 || solution.length === 0) return { status: 'wrong' };
  const pos = positionFromFen(fen);
  for (let k = 0; k < playerMoves.length; k++) {
    const move = parseUciMove(pos, playerMoves[k]!);
    if (!move) return { status: 'illegal' };
    const uci = toUci(pos, move);
    const after = pos.clone();
    after.play(move);
    const mates = after.isCheckmate();
    if (uci !== solution[2 * k] && !mates) return { status: 'wrong' };
    pos.play(move);
    if (mates) return { status: 'solved', alternative: uci !== solution[2 * k] };
    const replyUci = solution[2 * k + 1];
    if (!replyUci || 2 * k + 2 >= solution.length) return { status: 'solved', alternative: false };
    const reply = parseUciMove(pos, replyUci);
    if (!reply) return { status: 'solved', alternative: false };
    const san = makeSanAndPlay(pos, reply);
    if (k === playerMoves.length - 1) return { status: 'continue', reply: { uci: replyUci, san } };
  }
  return { status: 'wrong' };
}

/** Square of the piece to move after `done` correct player moves. */
export const linePuzzleHint = (solution: string[], done: number): string | null =>
  solution[2 * done]?.slice(0, 2) ?? null;

/** SAN of a UCI line from a position (stops at the first illegal move). */
export function uciLineToSan(fen: string, ucis: string[]): string[] {
  const pos = positionFromFen(fen);
  const out: string[] = [];
  for (const u of ucis) {
    const m = parseUciMove(pos, u);
    if (!m) break;
    out.push(makeSanAndPlay(pos, m));
  }
  return out;
}

/**
 * Lichess puzzle themes that train each mistake category. Missed chances train the pattern
 * from the attacker's side; allowed ones add defensive puzzles.
 */
export const CATEGORY_THEMES: Record<string, string[]> = {
  missed_mate: ['mateIn1', 'mateIn2', 'mateIn3', 'backRankMate'],
  missed_tactic: ['fork', 'pin', 'skewer', 'discoveredAttack', 'doubleCheck', 'deflection'],
  missed_capture: ['hangingPiece', 'capturingDefender', 'trappedPiece'],
  missed_trade: ['capturingDefender', 'intermezzo'],
  missed_threat: ['defensiveMove', 'intermezzo'],
  hanging_piece: ['hangingPiece', 'defensiveMove'],
  allowed_tactic: ['fork', 'pin', 'skewer', 'discoveredAttack', 'defensiveMove'],
  allowed_mate: ['mateIn1', 'mateIn2', 'backRankMate', 'defensiveMove'],
  missed_win: ['crushing', 'quietMove', 'sacrifice'],
  endgame_technique: ['pawnEndgame', 'rookEndgame', 'promotion', 'advancedPawn'],
  king_safety: ['kingsideAttack', 'exposedKing', 'attackingF2F7'],
};

export const THEME_LABELS: Record<string, string> = {
  mateIn1: 'Mate in 1',
  mateIn2: 'Mate in 2',
  mateIn3: 'Mate in 3',
  mateIn4: 'Mate in 4',
  mateIn5: 'Mate in 5',
  backRankMate: 'Back-rank mate',
  fork: 'Fork',
  pin: 'Pin',
  skewer: 'Skewer',
  discoveredAttack: 'Discovered attack',
  doubleCheck: 'Double check',
  deflection: 'Deflection',
  hangingPiece: 'Hanging piece',
  capturingDefender: 'Capture the defender',
  trappedPiece: 'Trapped piece',
  intermezzo: 'In-between move',
  defensiveMove: 'Defensive move',
  crushing: 'Crushing',
  quietMove: 'Quiet move',
  sacrifice: 'Sacrifice',
  pawnEndgame: 'Pawn endgame',
  rookEndgame: 'Rook endgame',
  promotion: 'Promotion',
  advancedPawn: 'Advanced pawn',
  kingsideAttack: 'Kingside attack',
  exposedKing: 'Exposed king',
  attackingF2F7: 'Attacking f2/f7',
};

export const themeLabel = (t: string) => THEME_LABELS[t] ?? t.replace(/([A-Z])/g, ' $1').trim();

/** Lichess puzzle page for a theme (opened by the player; ChessLab never calls it). */
export const lichessThemeUrl = (theme: string) => `https://lichess.org/training/${theme}`;

/**
 * Themes to focus on, weakest first: each category's themes in order of how often the
 * category shows up in recent games.
 */
export function focusThemes(categoryCounts: Record<string, number>, max = 8): string[] {
  const out: string[] = [];
  const cats = Object.entries(categoryCounts)
    .filter(([c, n]) => n > 0 && CATEGORY_THEMES[c])
    .sort((a, b) => b[1] - a[1]);
  for (const [c] of cats)
    for (const t of CATEGORY_THEMES[c]!) if (!out.includes(t) && out.length < max) out.push(t);
  return out;
}

export const START_PUZZLE_RATING = 1000;

/** Elo-style update; moves faster for the first 30 puzzles while the rating settles. */
export function puzzleRatingUpdate(
  rating: number,
  puzzleRating: number,
  solved: boolean,
  attemptsSoFar: number,
): number {
  const k = attemptsSoFar < 30 ? 40 : 16;
  const expected = 1 / (1 + 10 ** ((puzzleRating - rating) / 400));
  return Math.round(rating + k * ((solved ? 1 : 0) - expected));
}

/** Days until a missed puzzle comes back: 1, 3, 7, then 21 once it has been solved again. */
export function puzzleReviewInterval(previousDays: number | null, solved: boolean): number | null {
  if (!solved) return 1;
  if (previousDays === null) return null;
  if (previousDays < 3) return 3;
  if (previousDays < 7) return 7;
  if (previousDays < 21) return 21;
  return null;
}

/** The Lichess themes that train one mistake, using its evidence where it names the pattern. */
export function mistakeThemes(category: string, evidence: Record<string, unknown> = {}): string[] {
  const mateIn =
    typeof evidence.mateIn === 'number' ? Math.min(5, Math.max(1, evidence.mateIn)) : 0;
  switch (category) {
    case 'missed_mate':
      return mateIn ? [`mateIn${mateIn}`, 'backRankMate'] : ['mateIn1', 'mateIn2'];
    case 'allowed_mate':
      return ['defensiveMove', mateIn ? `mateIn${mateIn}` : 'mateIn2', 'backRankMate'];
    case 'missed_tactic':
      return evidence.motif === 'fork' ? ['fork'] : ['pin', 'skewer', 'discoveredAttack'];
    case 'allowed_tactic':
      return evidence.motifSan ? ['fork', 'defensiveMove'] : ['defensiveMove', 'pin'];
    case 'endgame_technique':
      if (evidence.theme === 'rook') return ['rookEndgame'];
      if (evidence.theme === 'king') return ['pawnEndgame'];
      if (evidence.theme === 'passed_pawn') return ['advancedPawn', 'promotion'];
      return ['pawnEndgame', 'rookEndgame'];
    case 'missed_threat':
      return ['defensiveMove', 'hangingPiece'];
    case 'hanging_piece':
      return ['hangingPiece', 'defensiveMove'];
    case 'missed_capture':
      return ['hangingPiece', 'capturingDefender'];
    case 'missed_trade':
      return ['capturingDefender', 'intermezzo'];
    case 'missed_win':
      return ['crushing', 'quietMove'];
    case 'king_safety':
      return ['exposedKing', 'kingsideAttack'];
    default:
      return [];
  }
}

export interface PracticeGroup {
  category: string;
  /** Serious mistakes of this kind in the games looked at. */
  count: number;
  /** Lichess themes, the one most of these mistakes point to first. */
  themes: string[];
}

/**
 * What to practise on Lichess: the most common mistake kinds, each with up to three themes,
 * ranked by how many of those mistakes the theme covers (ties keep the listed order).
 */
export function lichessPractice(
  mistakes: { category: string; evidence?: Record<string, unknown> | null }[],
  maxGroups = 3,
): PracticeGroup[] {
  const byCat = new Map<string, { count: number; votes: Map<string, number> }>();
  for (const m of mistakes) {
    const themes = mistakeThemes(m.category, m.evidence ?? {});
    if (!themes.length) continue;
    const g = byCat.get(m.category) ?? { count: 0, votes: new Map<string, number>() };
    g.count++;
    // Earlier themes in a mistake's list weigh slightly more, so order breaks ties.
    themes.forEach((t, i) => g.votes.set(t, (g.votes.get(t) ?? 0) + 1 - i * 0.01));
    byCat.set(m.category, g);
  }
  return [...byCat]
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, maxGroups)
    .map(([category, g]) => ({
      category,
      count: g.count,
      themes: [...g.votes]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([t]) => t),
    }));
}
