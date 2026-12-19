import { buildOpeningBook, type OpeningBook } from '@blindspot/chess-domain';
import { OPENINGS_TSV } from './openings-data.js';

let book: OpeningBook | null = null;

/** The Lichess opening book, built on first use (about 3,600 lines). */
export function openingBook(): OpeningBook {
  book ??= buildOpeningBook(OPENINGS_TSV);
  return book;
}
