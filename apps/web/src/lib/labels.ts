import type { TimeClass } from '@blindspot/api-contracts';
export const CATEGORY_LABEL: Record<string, string> = {
  missed_mate: 'Missed mate',
  allowed_mate: 'Allowed mate',
  missed_threat: 'Missed threat',
  hanging_piece: 'Hanging piece',
  missed_capture: 'Missed capture',
  missed_tactic: 'Missed tactic',
  missed_win: 'Missed win',
  allowed_tactic: 'Allowed tactic',
  missed_trade: 'Missed trade',
  their_threat: 'Their threat',
  endgame_technique: 'Endgame technique',
  king_safety: 'King safety',
  unclassified: 'Positional',
};

export const categoryLabel = (c: string) => CATEGORY_LABEL[c] ?? c;

/** Time classes with the lengths they cover (base + 40 × increment, as Lichess counts). */
export const TIME_CLASSES: [TimeClass, string][] = [
  ['bullet', 'Bullet (under 3 min)'],
  ['blitz', 'Blitz (3–8 min)'],
  ['rapid', 'Rapid (8–25 min)'],
  ['classical', 'Classical (25 min+)'],
  ['daily', 'Daily / correspondence'],
];
