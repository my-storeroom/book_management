import { extractVolumeNumber } from './volume';
import { normalizeTitle, resolveTitle, toHiragana } from './titleMatch';
import type { Book, OwnState, Snapshot, Work } from './types';

export type WorkChoice =
  | { mode: 'auto' }
  | { mode: 'existing'; workId: string }
  | { mode: 'new'; title: string };

export type BookUpdateField = 'title' | 'volumeLabel' | 'releaseDate';

/** すでに同じISBNの書籍がある場合の扱い */
export interface DupDecision {
  action: 'skip' | 'register' | 'setOwned';
  /** skip / setOwned のとき、新しい情報で更新する項目 */
  updateFields: BookUpdateField[];
}

/** 登録前の1冊分（一時リストの1件） */
export interface DraftItem {
  id: string;
  isbn: string | null;
  title: string;
  volumeLabel: string | null;
  releaseDate: string | null;
  ownState: OwnState;
  note: string | null;
  author: string | null;
  publisher: string | null;
  coverUrl: string | null;
  titleKana: string | null;
  workChoice: WorkChoice;
  dupDecision?: DupDecision;
}

export type BookRow = Book;

export interface RegistrationPlan {
  newWorks: Work[];
  newBooks: Book[];
  /** 既存の書籍の更新（所有状態の変更、情報の更新） */
  updatedBooks: Book[];
  skipped: number;
}

/** 読み（五十音順の並び替え用）。数字を含むもの（巻数まで含む読み）は使わない。空白は取り、ひらがなにそろえる */
export function workKana(kana: string | null): string | null {
  if (!kana) return null;
  const k = kana.normalize('NFKC');
  if (/\d/.test(k)) return null;
  const out = toHiragana(k).replace(/\s+/g, '');
  return out || null;
}

const activeWorks = (snapshot: Snapshot): Work[] =>
  snapshot.works.filter((w) => !w.deletedAt && !w.mergedInto);

/** 同じISBNの、削除されていない既存の書籍 */
export function findExistingByIsbn(snapshot: Snapshot, isbn: string | null): Book | undefined {
  if (!isbn) return undefined;
  return snapshot.books.find((b) => !b.deletedAt && b.isbn === isbn);
}

/** 自動判定の登録先（既存の作品に一致すれば、その作品） */
export function autoWork(item: DraftItem, snapshot: Snapshot): { workTitle: string; matchedWorkId: string | null } {
  const r = resolveTitle(item.title, activeWorks(snapshot), item.volumeLabel);
  return { workTitle: r.workTitle, matchedWorkId: r.matchedWorkId };
}

/** 登録先の作品の表示名と、新規作成になるか */
export function describeTarget(item: DraftItem, snapshot: Snapshot): { title: string; isNew: boolean } {
  const works = activeWorks(snapshot);
  if (item.workChoice.mode === 'existing') {
    const id = item.workChoice.workId;
    const w = works.find((x) => x.id === id);
    return { title: w?.title ?? '(不明な作品)', isNew: false };
  }
  if (item.workChoice.mode === 'new') return { title: item.workChoice.title.trim(), isNew: true };
  const a = autoWork(item, snapshot);
  const matched = works.find((x) => x.id === a.matchedWorkId);
  return { title: matched?.title ?? a.workTitle, isNew: !matched };
}

/** 既存の書籍と、取得した情報の違い（4-5） */
export function differences(existing: Book, item: DraftItem): BookUpdateField[] {
  const out: BookUpdateField[] = [];
  if (item.title.trim() && item.title.trim() !== existing.title) out.push('title');
  if ((item.volumeLabel ?? null) !== (existing.volumeLabel ?? null) && item.volumeLabel) out.push('volumeLabel');
  if (item.releaseDate && item.releaseDate !== existing.releaseDate) out.push('releaseDate');
  return out;
}

/**
 * 一時リストをまとめて登録するための変更内容を作る。
 * 同じISBNが登録済みの項目は、dupDecision が決まっていること（なければエラー）。
 * 同じ新規作品名の項目は、1つの新規作品にまとめる。
 */
export function buildRegistration(
  items: readonly DraftItem[],
  snapshot: Snapshot,
  now: string,
  newId: () => string,
): RegistrationPlan {
  const plan: RegistrationPlan = { newWorks: [], newBooks: [], updatedBooks: [], skipped: 0 };
  const newWorkByKey = new Map<string, Work>();
  const works = activeWorks(snapshot);

  for (const item of items) {
    const existing = findExistingByIsbn(snapshot, item.isbn);
    if (existing) {
      const d = item.dupDecision;
      if (!d) throw new Error('同じISBNの扱いが決まっていません。');
      if (d.action !== 'register') {
        let next: Book = { ...existing };
        if (d.action === 'setOwned') next = { ...next, ownState: '所有' };
        if (d.updateFields.includes('title')) next = { ...next, title: item.title.trim() };
        if (d.updateFields.includes('volumeLabel')) {
          next = { ...next, volumeLabel: item.volumeLabel, volumeNumber: extractVolumeNumber(item.volumeLabel) };
        }
        if (d.updateFields.includes('releaseDate')) next = { ...next, prevReleaseDate: existing.releaseDate, releaseDate: item.releaseDate };
        if (JSON.stringify(next) !== JSON.stringify(existing)) plan.updatedBooks.push(next);
        else plan.skipped += 1;
        continue;
      }
    }

    // 登録先の作品を決める
    let workId: string;
    const choice = item.workChoice;
    const matched = choice.mode === 'existing'
      ? works.find((w) => w.id === choice.workId)
      : choice.mode === 'auto'
        ? works.find((w) => w.id === autoWork(item, snapshot).matchedWorkId)
        : undefined;

    if (matched) {
      workId = matched.id;
    } else {
      const workTitle = (choice.mode === 'new' ? choice.title : autoWork(item, snapshot).workTitle).trim() || item.title.trim();
      const key = normalizeTitle(workTitle);
      let work = newWorkByKey.get(key);
      if (!work) {
        work = {
          id: newId(), title: workTitle,
          titleKana: workKana(item.titleKana),
          author: item.author, publisher: item.publisher, status: '不明',
          aliases: null, nextReleaseDate: null, nextReleaseVolume: null, releaseNote: null, note: null,
          coverUrl: item.coverUrl, releaseCheckedOn: null, mergedInto: null,
          createdAt: now, updatedAt: now, version: 1, deletedAt: null,
        };
        newWorkByKey.set(key, work);
        plan.newWorks.push(work);
      }
      workId = work.id;
    }

    plan.newBooks.push({
      id: newId(), workId, title: item.title.trim(), volumeLabel: item.volumeLabel,
      volumeNumber: extractVolumeNumber(item.volumeLabel), manualOrder: null,
      isbn: item.isbn, releaseDate: item.releaseDate, prevReleaseDate: null,
      ownState: item.ownState, note: item.note, coverUrl: item.coverUrl,
      createdAt: now, updatedAt: now, version: 1, deletedAt: null,
    });
  }
  return plan;
}
