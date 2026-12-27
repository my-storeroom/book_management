import { countBooks } from './counts';
import type { Book, Snapshot, Work } from './types';

export interface UpcomingItem {
  key: string;
  date: string;
  workId: string;
  workTitle: string;
  /** 巻数・巻名、または書籍タイトル */
  label: string;
  kind: 'book' | 'work';
}

const activeWork = (w: Work) => !w.deletedAt && !w.mergedInto;

function activeBooks(snapshot: Snapshot): { book: Book; work: Work }[] {
  const works = new Map(snapshot.works.filter(activeWork).map((w) => [w.id, w]));
  const out: { book: Book; work: Work }[] = [];
  for (const book of snapshot.books) {
    const work = works.get(book.workId);
    if (work && !book.deletedAt) out.push({ book, work });
  }
  return out;
}

const bookLabel = (b: Book) => b.volumeLabel ?? b.title;

/** 発売予定を表示する期間の終わり：翌月の月末（例：1月中はずっと2月末、2月1日になると3月末） */
export function upcomingEnd(today: string): string {
  const [y, m] = today.split('-').map(Number);
  const end = new Date(y, m + 1, 0); // m は1始まりなので、(m + 1) 月の0日 ＝ 翌月の末日
  const p = (n: number) => String(n).padStart(2, '0');
  return `${end.getFullYear()}-${p(end.getMonth() + 1)}-${p(end.getDate())}`;
}

/**
 * 発売予定（10-2）：未所有の書籍で、発売日が今日から翌月末までのもの。発売日順。
 * 作品に「次回発売予定日」だけが入っている場合も含める（同じ日付の未所有の書籍が登録済みなら、重複しない）。
 */
export function upcomingReleases(snapshot: Snapshot, today: string): UpcomingItem[] {
  const end = upcomingEnd(today);
  const inRange = (d: string | null): d is string => Boolean(d && d >= today && d <= end);

  const items: UpcomingItem[] = [];
  const all = activeBooks(snapshot);
  for (const { book, work } of all) {
    if (book.ownState === '所有' || !inRange(book.releaseDate)) continue;
    items.push({ key: `b:${book.id}`, date: book.releaseDate, workId: work.id, workTitle: work.title, label: bookLabel(book), kind: 'book' });
  }
  for (const w of snapshot.works.filter(activeWork)) {
    if (!inRange(w.nextReleaseDate)) continue;
    const covered = all.some((x) => x.work.id === w.id && x.book.ownState !== '所有' && x.book.releaseDate === w.nextReleaseDate);
    if (covered) continue;
    items.push({ key: `w:${w.id}`, date: w.nextReleaseDate, workId: w.id, workTitle: w.title, label: w.nextReleaseVolume ?? '次回の発売', kind: 'work' });
  }
  return items.sort((a, b) => a.date.localeCompare(b.date) || a.workTitle.localeCompare(b.workTitle, 'ja'));
}

/** 買い忘れ候補（10-3）：発売日を過ぎている未所有の書籍。発売日が新しい順 */
export function forgottenBooks(snapshot: Snapshot, today: string): UpcomingItem[] {
  return activeBooks(snapshot)
    .filter(({ book }) => book.ownState !== '所有' && book.releaseDate !== null && book.releaseDate < today)
    .map(({ book, work }) => ({
      key: `b:${book.id}`, date: book.releaseDate!, workId: work.id, workTitle: work.title, label: bookLabel(book), kind: 'book' as const,
    }))
    .sort((a, b) => b.date.localeCompare(a.date) || a.workTitle.localeCompare(b.workTitle, 'ja'));
}

/**
 * 所有状況（10-4）。
 *  - owned：所持している冊数の総数（発売前の予約分も含む）
 *  - unowned：未所有の冊数（発売済みで、まだ持っていない本。発売前は含めない）
 */
export function ownershipSummary(snapshot: Snapshot, today: string): { works: number; owned: number; unowned: number } {
  const works = snapshot.works.filter(activeWork);
  const books = activeBooks(snapshot).map((x) => x.book);
  const c = countBooks(books, today);
  return { works: works.length, owned: books.filter((b) => b.ownState === '所有').length, unowned: c.unowned };
}

export interface RecentBook {
  id: string;
  workId: string;
  workTitle: string;
  volumeLabel: string | null;
  title: string;
  createdAt: string;
}

/** 最近追加した書籍（10-5）：登録が新しい順に5冊 */
export function recentBooks(snapshot: Snapshot, count = 5): RecentBook[] {
  return activeBooks(snapshot)
    .sort((a, b) => b.book.createdAt.localeCompare(a.book.createdAt))
    .slice(0, count)
    .map(({ book, work }) => ({
      id: book.id, workId: work.id, workTitle: work.title, volumeLabel: book.volumeLabel, title: book.title, createdAt: book.createdAt,
    }));
}

/** 発売情報の更新状況（10-6）：発売情報を最後に確認した日と、継続中の作品の発売日の状況 */
export function releaseInfoStatus(snapshot: Snapshot): { lastChecked: string | null; withDate: number; undecided: number } {
  const works = snapshot.works.filter(activeWork);
  const lastChecked = works.map((w) => w.releaseCheckedOn).filter((d): d is string => Boolean(d)).sort().at(-1) ?? null;
  const continuing = works.filter((w) => w.status === '継続中');
  return {
    lastChecked,
    withDate: continuing.filter((w) => w.nextReleaseDate).length,
    undecided: continuing.filter((w) => !w.nextReleaseDate).length,
  };
}
