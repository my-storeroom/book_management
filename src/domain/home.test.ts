import { describe, expect, it } from 'vitest';
import { forgottenBooks, ownershipSummary, recentBooks, releaseInfoStatus, upcomingEnd, upcomingReleases } from './home';
import type { Book, Snapshot, Work } from './types';

const TODAY = '2026-12-19';
const work = (id: string, over: Partial<Work> = {}): Work => ({
  id, title: `作品${id}`, titleKana: null, author: null, publisher: null, status: '継続中', aliases: null,
  nextReleaseDate: null, nextReleaseVolume: null, releaseNote: null, note: null, coverUrl: null,
  releaseCheckedOn: null, mergedInto: null, createdAt: '', updatedAt: '', version: 1, deletedAt: null, ...over,
});
const book = (id: string, workId: string, over: Partial<Book> = {}): Book => ({
  id, workId, title: `書籍${id}`, volumeLabel: id, volumeNumber: null, manualOrder: null, isbn: null, releaseDate: null,
  prevReleaseDate: null, ownState: '未所有', note: null, coverUrl: null, createdAt: '2026-01-01T00:00:00Z', updatedAt: '', version: 1, deletedAt: null, ...over,
});
const snap = (works: Work[], books: Book[]): Snapshot => ({ works, books, history: [], historyData: [], settings: [], notified: [] });

describe('ホーム画面', () => {
  const s = snap(
    [work('A', { nextReleaseDate: '2026-12-25', nextReleaseVolume: '9巻' }), work('B'), work('C', { status: '完結' }), work('D', { deletedAt: 'x' })],
    [
      book('a1', 'A', { releaseDate: '2026-12-25' }), // 作品の次回発売予定日と同じ → 重複しない
      book('b1', 'B', { releaseDate: '2026-12-22' }),
      book('b2', 'B', { releaseDate: '2026-12-10' }), // 今月だが過ぎている → 買い忘れ候補
      book('b3', 'B', { releaseDate: '2026-12-30', ownState: '所有' }), // 所有済みは対象外
      book('b4', 'B', { releaseDate: '2027-01-05' }), // 来月
      book('b5', 'B', { releaseDate: '2026-11-01' }),
      book('c1', 'C', { releaseDate: null }), // 発売日なし → 買い忘れ候補にしない
      book('d1', 'D', { releaseDate: '2026-12-21' }), // 削除済み作品
    ],
  );

  it('表示する期間は、今日から翌月末まで', () => {
    expect(upcomingEnd('2027-01-01')).toBe('2027-02-28');
    expect(upcomingEnd('2027-01-31')).toBe('2027-02-28');
    expect(upcomingEnd('2027-02-01')).toBe('2027-03-31');
    expect(upcomingEnd('2028-01-15')).toBe('2028-02-29'); // うるう年
    expect(upcomingEnd('2026-12-19')).toBe('2027-01-31'); // 年をまたぐ
  });

  it('発売予定：未所有、今日から翌月末まで、発売日順。作品の次回発売予定日は、同じ日付の書籍がなければ含める', () => {
    // b4（2027-01-05）は翌月なので含む。2027-02-01 以降は含まない
    expect(upcomingReleases(s, TODAY).map((i) => [i.key, i.date])).toEqual([
      ['b:b1', '2026-12-22'], ['b:a1', '2026-12-25'], ['b:b4', '2027-01-05'],
    ]);
    const s2 = snap([work('E', { nextReleaseDate: '2026-12-28', nextReleaseVolume: '3巻' }), work('F', { nextReleaseDate: '2027-02-01' })], []);
    const r = upcomingReleases(s2, TODAY);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ kind: 'work', label: '3巻', date: '2026-12-28' });
  });

  it('買い忘れ候補：発売日を過ぎた未所有の書籍。新しい順', () => {
    expect(forgottenBooks(s, TODAY).map((i) => i.key)).toEqual(['b:b2', 'b:b5']);
  });

  it('所有状況：総作品数（削除済みを除く）、所持している冊数の総数（発売前の予約分を含む）、未所有冊数（発売前は含めない）', () => {
    expect(ownershipSummary(s, TODAY)).toEqual({ works: 3, owned: 1, unowned: 3 });
  });

  it('最近追加した書籍：登録が新しい順に5冊', () => {
    const books = Array.from({ length: 7 }, (_, i) => book(`x${i}`, 'A', { createdAt: `2026-12-0${i + 1}T00:00:00Z` }));
    const r = recentBooks(snap([work('A')], books));
    expect(r).toHaveLength(5);
    expect(r[0].id).toBe('x6');
  });

  it('発売情報の更新状況', () => {
    const st = releaseInfoStatus(snap([work('A', { releaseCheckedOn: '2026-12-01', nextReleaseDate: '2027-01-01' }), work('B', { releaseCheckedOn: '2026-12-10' }), work('C', { status: '完結' })], []));
    expect(st).toEqual({ lastChecked: '2026-12-10', withDate: 1, undecided: 1 });
  });
});
