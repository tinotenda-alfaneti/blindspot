export const PIECE_NAMES = ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'] as const;
export type PieceName = (typeof PIECE_NAMES)[number];

const LETTER: Record<string, PieceName> = {
  N: 'knight',
  B: 'bishop',
  R: 'rook',
  Q: 'queen',
  K: 'king',
};

/** The piece that makes a SAN move (castling is a king move). Null when it isn't a move. */
export function pieceOfSan(san: string | null | undefined): PieceName | null {
  if (!san) return null;
  if (san.startsWith('O-O')) return 'king';
  const letter = LETTER[san[0]!];
  if (letter) return letter;
  return /^[a-h]/.test(san) ? 'pawn' : null;
}
