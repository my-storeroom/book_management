import type { Book } from './types';

export type BookSortBy = 'volume' | 'release';

const collator = new Intl.Collator('ja', { numeric: true });
const byTitle = (a: Book, b: Book) => collator.compare(a.title, b.title);

function byDate(a: Book, b: Book): number {
  if (a.releaseDate === b.releaseDate) return 0;
  if (!a.releaseDate) return 1; // 空欄は後ろ
  if (!b.releaseDate) return -1;
  return a.releaseDate < b.releaseDate ? -1 : 1;
}

/**
 * 書籍の並び順（3-5）。
 *  volume：数字として読める巻数を数値順（2.5 も数値として扱う）。数字でないものは、その後ろ
 *  release：発売日順（空欄は後ろ）
 */
export function sortBooks(books: readonly Book[], by: BookSortBy): Book[] {
  const cmp = (a: Book, b: Book): number => {
    if (by === 'release') return byDate(a, b) || compareVolume(a, b) || byTitle(a, b);
    return compareVolume(a, b) || byDate(a, b) || byTitle(a, b);
  };
  return [...books].sort(cmp);
}

function compareVolume(a: Book, b: Book): number {
  const an = a.volumeNumber;
  const bn = b.volumeNumber;
  if (an !== null && bn !== null) return an - bn;
  if (an !== null) return -1;
  if (bn !== null) return 1;
  // どちらも数字でない巻名：手動の並び順があればそれを使う
  if (a.manualOrder !== null && b.manualOrder !== null) return a.manualOrder - b.manualOrder;
  if (a.manualOrder !== null) return -1;
  if (b.manualOrder !== null) return 1;
  return 0;
}
