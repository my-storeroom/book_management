import { toDateString } from './date';
import type { Book, Snapshot, Work } from './types';

export const TRASH_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** 完全削除の予定日（削除から30日後）。'YYYY-MM-DD' */
export function purgeDate(deletedAt: string): string {
  return toDateString(new Date(new Date(deletedAt).getTime() + TRASH_DAYS * DAY_MS));
}

export function isExpired(deletedAt: string | null, now: Date): boolean {
  if (!deletedAt) return false;
  return now.getTime() - new Date(deletedAt).getTime() >= TRASH_DAYS * DAY_MS;
}

/** 作品を削除する：作品と、まだ削除されていない書籍に、同じ削除日時を付ける */
export function trashWork(work: Work, books: readonly Book[], now: string): { work: Work; books: Book[] } {
  return {
    work: { ...work, deletedAt: now },
    books: books.filter((b) => b.workId === work.id && !b.deletedAt).map((b) => ({ ...b, deletedAt: now })),
  };
}

/** 作品を元に戻す：作品と同時に削除された書籍（同じ削除日時）も戻す */
export function restoreWork(work: Work, books: readonly Book[]): { work: Work; books: Book[] } {
  return {
    work: { ...work, deletedAt: null },
    books: books
      .filter((b) => b.workId === work.id && b.deletedAt !== null && b.deletedAt === work.deletedAt)
      .map((b) => ({ ...b, deletedAt: null })),
  };
}

/** 30日を過ぎたもの。作品を消すときは、その作品の書籍もすべて消す（孤立した書籍を残さない） */
export function expiredRows(snapshot: Snapshot, now: Date): { works: Work[]; books: Book[] } {
  const works = snapshot.works.filter((w) => isExpired(w.deletedAt, now));
  const ids = new Set(works.map((w) => w.id));
  const books = snapshot.books.filter((b) => isExpired(b.deletedAt, now) || ids.has(b.workId));
  return { works, books };
}

/** 作品を完全に削除する対象（作品と、その作品のすべての書籍） */
export function permanentDeleteWork(snapshot: Snapshot, workId: string): { works: Work[]; books: Book[] } {
  return {
    works: snapshot.works.filter((w) => w.id === workId),
    books: snapshot.books.filter((b) => b.workId === workId),
  };
}

/** ゴミ箱の中身すべて：削除済みの作品と、その作品の書籍すべて、削除済みの書籍 */
export function trashContents(snapshot: Snapshot): { works: Work[]; books: Book[] } {
  const works = snapshot.works.filter((w) => w.deletedAt);
  const ids = new Set(works.map((w) => w.id));
  const books = snapshot.books.filter((b) => b.deletedAt || ids.has(b.workId));
  return { works, books };
}
