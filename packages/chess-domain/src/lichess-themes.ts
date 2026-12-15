/**
 * Lichess puzzle themes for the player's mistakes. Blindspot only builds links; the player
 * opens them and solves the puzzles on Lichess.
 */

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
  smotheredMate: 'Smothered mate',
  attraction: 'Attraction',
  interference: 'Interference',
  clearance: 'Clearance',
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

/** Lichess puzzle page for a theme (opened by the player; Blindspot never calls it). */
export const lichessThemeUrl = (theme: string) => `https://lichess.org/training/${theme}`;

/** The Lichess themes that train one mistake, using its evidence where it names the pattern. */
/** Lichess theme for each named tactic (overloading is trained under deflection there). */
const MOTIF_THEME: Record<string, string> = {
  fork: 'fork',
  pin: 'pin',
  skewer: 'skewer',
  discovered_attack: 'discoveredAttack',
  discovered_check: 'discoveredAttack',
  double_check: 'doubleCheck',
  removing_defender: 'capturingDefender',
  overloaded: 'deflection',
  deflection: 'deflection',
  attraction: 'attraction',
  interference: 'interference',
  clearance: 'clearance',
  trapped_piece: 'trappedPiece',
  back_rank_mate: 'backRankMate',
  smothered_mate: 'smotheredMate',
  promotion: 'promotion',
};

export function mistakeThemes(category: string, evidence: Record<string, unknown> = {}): string[] {
  const mateIn =
    typeof evidence.mateIn === 'number' ? Math.min(5, Math.max(1, evidence.mateIn)) : 0;
  const named = typeof evidence.motif === 'string' ? MOTIF_THEME[evidence.motif] : undefined;
  if (named) {
    if (category === 'missed_tactic') return [named];
    if (category === 'allowed_tactic') return [named, 'defensiveMove'];
    if (category === 'missed_mate' && mateIn) return [named, `mateIn${mateIn}`];
    if (category === 'allowed_mate') return ['defensiveMove', named];
  }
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
