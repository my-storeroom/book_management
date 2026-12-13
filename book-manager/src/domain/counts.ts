import type { Book } from './types';

/** 発売日が空欄、または今日以前なら発売済み。 */
export function isReleased(book: Book, today: string): boolean {
  return !book.releaseDate || book.releaseDate <= today;
}

/** 所有冊数／総冊数。削除済みと発売前の書籍はどちらにも含めない。 */
export function countBooks(books: readonly Book[], today: string) {
  let owned = 0;
  let total = 0;
  for (const b of books) {
    if (b.deletedAt || !isReleased(b, today)) continue;
    total += 1;
    if (b.ownState === '所有') owned += 1;
  }
  return { owned, total, unowned: total - owned };
}
