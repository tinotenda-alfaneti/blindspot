export const CATEGORY_LABEL: Record<string, string> = {
  missed_mate: 'Missed mate',
  allowed_mate: 'Allowed mate',
  missed_threat: 'Missed threat',
  hanging_piece: 'Hanging piece',
  missed_capture: 'Missed capture',
  missed_tactic: 'Missed tactic',
  missed_win: 'Missed win',
  unclassified: 'Unclassified',
};

export const categoryLabel = (c: string) => CATEGORY_LABEL[c] ?? c;
