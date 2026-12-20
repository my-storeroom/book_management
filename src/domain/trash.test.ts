import { describe, expect, it } from 'vitest';
import { expiredRows, isExpired, permanentDeleteWork, purgeDate, restoreWork, trashContents, trashWork } from './trash';
import type { Book, Snapshot, Work } from './types';

const work = (id: string, over: Partial<Work> = {}): Work => ({
  id, title: id, titleKana: null, author: null, publisher: null, status: '不明', aliases: null,
  nextReleaseDate: null, nextReleaseVolume: null, releaseNote: null, note: null, coverUrl: null,
  releaseCheckedOn: null, mergedInto: null, createdAt: '', updatedAt: '', version: 1, deletedAt: null, ...over,
});
const book = (id: string, workId: string, over: Partial<Book> = {}): Book => ({
  id, workId, title: id, volumeLabel: null, volumeNumber: null, manualOrder: null, isbn: null, releaseDate: null,
  prevReleaseDate: null, ownState: null, note: null, coverUrl: null, createdAt: '', updatedAt: '', version: 1, deletedAt: null, ...over,
});
const snap = (works: Work[], books: Book[]): Snapshot => ({ works, books, history: [], historyData: [], settings: [], notified: [] });

describe('trash', () => {
  it('完全削除の予定日は、削除の30日後', () => {
    expect(purgeDate('2026-12-01T03:00:00Z')).toBe('2026-12-31');
  });

  it('30日を過ぎたかを判定する', () => {
    const now = new Date('2027-01-01T00:00:00Z');
    expect(isExpired('2026-12-01T00:00:00Z', now)).toBe(true);
    expect(isExpired('2026-12-03T00:00:00Z', now)).toBe(false);
    expect(isExpired(null, now)).toBe(false);
  });

  it('作品を削除すると、削除されていない書籍も同じ日時でゴミ箱に入る', () => {
    const r = trashWork(work('w'), [book('a', 'w'), book('b', 'w', { deletedAt: 'old' }), book('c', 'x')], 'NOW');
    expect(r.work.deletedAt).toBe('NOW');
    expect(r.books.map((b) => b.id)).toEqual(['a']);
  });

  it('作品を戻すと、同時に削除された書籍だけが戻る（先に個別に削除した書籍は戻らない）', () => {
    const w = work('w', { deletedAt: 'NOW' });
    const r = restoreWork(w, [book('a', 'w', { deletedAt: 'NOW' }), book('b', 'w', { deletedAt: 'EARLIER' })]);
    expect(r.work.deletedAt).toBeNull();
    expect(r.books.map((b) => b.id)).toEqual(['a']);
  });

  it('期限切れの作品を消すときは、その作品の書籍もすべて消す', () => {
    const s = snap(
      [work('w1', { deletedAt: '2026-11-01T00:00:00Z' }), work('w2', { deletedAt: '2026-12-30T00:00:00Z' })],
      [book('a', 'w1'), book('b', 'w1', { deletedAt: '2026-11-01T00:00:00Z' }), book('c', 'w2'), book('d', 'w2', { deletedAt: '2026-11-02T00:00:00Z' })],
    );
    const r = expiredRows(s, new Date('2027-01-01T00:00:00Z'));
    expect(r.works.map((w) => w.id)).toEqual(['w1']);
    expect(r.books.map((b) => b.id).sort()).toEqual(['a', 'b', 'd']);
  });

  it('作品の完全削除の対象は、その作品のすべての書籍', () => {
    const s = snap([work('w1')], [book('a', 'w1'), book('b', 'w1', { deletedAt: 'x' }), book('c', 'w2')]);
    expect(permanentDeleteWork(s, 'w1').books.map((b) => b.id)).toEqual(['a', 'b']);
  });

  it('ゴミ箱を空にする対象：削除済みの作品とその書籍すべて、削除済みの書籍', () => {
    const s = snap([work('w1', { deletedAt: 'x' }), work('w2')], [book('a', 'w1'), book('b', 'w2', { deletedAt: 'y' }), book('c', 'w2')]);
    const r = trashContents(s);
    expect(r.works.map((w) => w.id)).toEqual(['w1']);
    expect(r.books.map((b) => b.id).sort()).toEqual(['a', 'b']);
  });
});
