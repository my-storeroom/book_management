import { describe, expect, it } from 'vitest';
import { daysBetween, dueNotifications, staleNotified, stageFor } from './notifications';
import type { Book, NotifiedRow, Snapshot, Work } from './types';

const TODAY = '2026-12-19';
const work = (id: string, over: Partial<Work> = {}): Work => ({
  id, title: `作品${id}`, titleKana: null, author: null, publisher: null, status: '継続中', aliases: null,
  nextReleaseDate: null, nextReleaseVolume: null, releaseNote: null, note: null, coverUrl: null,
  releaseCheckedOn: null, mergedInto: null, createdAt: '', updatedAt: '', version: 1, deletedAt: null, ...over,
});
const book = (id: string, workId: string, over: Partial<Book> = {}): Book => ({
  id, workId, title: `書籍${id}`, volumeLabel: id, volumeNumber: null, manualOrder: null, isbn: null, releaseDate: null,
  prevReleaseDate: null, ownState: '未所有', note: null, coverUrl: null, createdAt: '', updatedAt: '', version: 1, deletedAt: null, ...over,
});
const snap = (works: Work[], books: Book[]): Snapshot => ({ works, books, history: [], historyData: [], settings: [], notified: [] });
const done = (bookId: string, kind: NotifiedRow['kind'], targetDate: string): NotifiedRow => ({ bookId, kind, targetDate, notifiedAt: '' });

describe('通知の段階', () => {
  it('当日・1日前・2〜7日前（7日前の通知）。それ以外は通知しない', () => {
    expect([0, 1, 2, 7, 8, -1].map(stageFor)).toEqual(['当日', '1日前', '7日前', '7日前', null, null]);
    expect(daysBetween('2026-12-19', '2026-12-26')).toBe(7);
  });
});

describe('dueNotifications', () => {
  const s = snap([work('A'), work('B', { nextReleaseDate: '2026-12-21', nextReleaseVolume: '5巻' })], [
    book('a1', 'A', { releaseDate: '2026-12-19' }), // 当日
    book('a2', 'A', { releaseDate: '2026-12-20' }), // 1日前
    book('a3', 'A', { releaseDate: '2026-12-24' }), // 7日前
    book('a4', 'A', { releaseDate: '2027-01-30' }), // まだ先
    book('a5', 'A', { releaseDate: '2026-12-19', ownState: '所有' }), // 所有済み
    book('a6', 'A', { releaseDate: '2026-12-18' }), // 過ぎた
  ]);

  it('未所有の書籍のうち、今の段階のものだけを通知し、作品の次回発売予定日も対象にする', () => {
    const due = dueNotifications(s, TODAY, []);
    expect(due.map((d) => [d.target.key, d.kind])).toEqual([['a1', '当日'], ['a2', '1日前'], ['work:B', '7日前'], ['a3', '7日前']]);
  });

  it('同じ書籍・同じ段階・同じ発売日は、1回だけ', () => {
    const due = dueNotifications(s, TODAY, [done('a1', '当日', '2026-12-19'), done('a2', '1日前', '2026-12-20')]);
    expect(due.map((d) => d.target.key)).toEqual(['work:B', 'a3']);
  });

  it('発売日が変わったら、新しい日付で、また通知する', () => {
    const changed = snap([work('A')], [book('a3', 'A', { releaseDate: '2026-12-25' })]);
    expect(dueNotifications(changed, TODAY, [done('a3', '7日前', '2026-12-24')])).toHaveLength(1);
  });

  it('書籍と同じ日付の次回発売予定日は、重複して通知しない', () => {
    const t = snap([work('A', { nextReleaseDate: '2026-12-24' })], [book('a3', 'A', { releaseDate: '2026-12-24' })]);
    expect(dueNotifications(t, TODAY, []).map((d) => d.target.key)).toEqual(['a3']);
  });

  it('発売日から30日以上たった記録は、片付ける対象', () => {
    expect(staleNotified([done('x', '当日', '2026-11-01'), done('y', '当日', '2026-12-10')], TODAY).map((n) => n.bookId)).toEqual(['x']);
  });
});
