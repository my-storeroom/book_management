import { describe, expect, it } from 'vitest';
import {
  buildRows, filterRows, pageNumbers, parseParams, sortRows, toSearchParams, totalPages, DEFAULT_PARAMS,
} from './worksView';
import type { Book, Snapshot, Work } from './types';

const work = (id: string, title: string, over: Partial<Work> = {}): Work => ({
  id, title, titleKana: null, author: null, publisher: null, status: '継続中', aliases: null,
  nextReleaseDate: null, nextReleaseVolume: null, releaseNote: null, note: null, coverUrl: null,
  releaseCheckedOn: null, mergedInto: null, createdAt: '', updatedAt: '', version: 1, deletedAt: null, ...over,
});
const book = (id: string, workId: string, own: '所有' | '未所有'): Book => ({
  id, workId, title: id, volumeLabel: null, volumeNumber: null, manualOrder: null, isbn: null,
  releaseDate: '2020-01-01', prevReleaseDate: null, ownState: own, note: null, coverUrl: null,
  createdAt: '', updatedAt: '', version: 1, deletedAt: null,
});
const snap = (works: Work[], books: Book[]): Snapshot =>
  ({ works, books, history: [], historyData: [], settings: [], notified: [] });

const S = snap(
  [
    work('a', '漢字の作品', { titleKana: 'かんじのさくひん', author: '山田', status: '完結' }),
    work('b', 'あいうえお', { nextReleaseDate: '2027-02-01', publisher: '出版B' }),
    work('c', 'カタカナ作品', { nextReleaseDate: '2027-01-01', nextReleaseVolume: '5巻' }),
    work('d', 'さしすせそ', { nextReleaseVolume: '3巻' }),
    work('e', '削除済み', { deletedAt: 'x' }),
    work('f', '統合済み', { mergedInto: 'b' }),
  ],
  [book('1', 'a', '所有'), book('2', 'a', '未所有'), book('3', 'b', '所有')],
);
const rows = buildRows(S, '2026-12-16');
const ids = (r: { work: Work }[]) => r.map((x) => x.work.id);

describe('worksView', () => {
  it('削除済み・統合済みの作品は一覧に出ない。冊数を数える', () => {
    expect(rows).toHaveLength(4);
    expect(rows.find((r) => r.work.id === 'a')).toMatchObject({ owned: 1, total: 2, unowned: 1 });
  });

  it('標準はふりがな順（かな・読みのある漢字を含めて五十音順）', () => {
    expect(ids(sortRows(rows, 'title', 'asc'))).toEqual(['b', 'c', 'a', 'd']);
    expect(ids(sortRows(rows, 'title', 'desc'))).toEqual(['d', 'a', 'c', 'b']);
  });

  it('発売予定日順：日付が近い → 日付未定 → 予定なし → 完結', () => {
    expect(ids(sortRows(rows, 'release', 'asc'))).toEqual(['c', 'b', 'd', 'a']);
  });

  it('作者・出版社の空欄は、昇順でも降順でも末尾', () => {
    expect(sortRows(rows, 'author', 'asc')[0].work.id).toBe('a');
    expect(sortRows(rows, 'author', 'desc')[0].work.id).toBe('a');
  });

  it('検索：タイトル・作者・出版社・読みを、ひらがな・カタカナの違いを無視して探す', () => {
    const q = (s: string) => ids(filterRows(rows, { ...DEFAULT_PARAMS, q: s }));
    expect(q('かたかな')).toEqual(['c']);
    expect(q('やまだ')).toEqual([]);
    expect(q('山田')).toEqual(['a']);
    expect(q('出版b')).toEqual(['b']);
    expect(q('かんじ')).toEqual(['a']);
  });

  it('絞り込み：検索と併用できる', () => {
    expect(ids(filterRows(rows, { ...DEFAULT_PARAMS, own: 'unowned' }))).toEqual(['a']);
    expect(ids(filterRows(rows, { ...DEFAULT_PARAMS, date: 'set' })).sort()).toEqual(['b', 'c']);
    expect(ids(filterRows(rows, { ...DEFAULT_PARAMS, status: '完結' }))).toEqual(['a']);
    // 「発売予定日が未定」には、続刊なしの完結（a）を含めない
    expect(ids(filterRows(rows, { ...DEFAULT_PARAMS, date: 'unset' })).sort()).toEqual(['d']);
    expect(ids(filterRows(rows, { ...DEFAULT_PARAMS, date: 'set', q: 'カタ' }))).toEqual(['c']);
  });

  it('検索式（or・and・not:・括弧）が使える', () => {
    const q = (s: string) => ids(filterRows(rows, { ...DEFAULT_PARAMS, q: s })).sort();
    expect(q('かたかな or あいうえお')).toEqual(['b', 'c']);
    expect(q('(かたかな or あいうえお) 出版b')).toEqual(['b']);
    expect(q('not:かたかな')).toEqual(['a', 'b', 'd']);
  });

  it('除外：タイトル・作者・出版社などに当てはまる作品を除く。メモは別の欄で、含む・除くを指定する', () => {
    const base = snap(
      [work('a', '作品A', { author: '山田', note: '図書館で借りた' }), work('b', '作品B', { releaseNote: '特装版あり' }), work('c', '作品C')],
      [],
    );
    const r = buildRows(base, '2026-12-16');
    const f = (p: Partial<typeof DEFAULT_PARAMS>) => ids(filterRows(r, { ...DEFAULT_PARAMS, ...p })).sort();
    expect(f({ ex: '山田' })).toEqual(['b', 'c']);
    expect(f({ memo: '特装版' })).toEqual(['b']); // 発売情報メモも対象
    expect(f({ memo: '借りた' })).toEqual(['a']); // 作品メモも対象
    expect(f({ xmemo: '特装版 or 借りた' })).toEqual(['c']);
    expect(f({ q: '特装版' })).toEqual([]); // 既存の検索欄は、メモを見ない
    expect(f({ ex: '作品', memo: '借りた' })).toEqual([]);
  });

  it('URLとの相互変換（初期値は含めない）', () => {
    expect(toSearchParams(DEFAULT_PARAMS).toString()).toBe('');
    const p = { ...DEFAULT_PARAMS, q: 'あ', ex: 'い', memo: 'う', xmemo: 'え', sort: 'owned' as const, dir: 'desc' as const, page: 3 };
    expect(parseParams(toSearchParams(p))).toEqual(p);
    expect(parseParams(new URLSearchParams('page=abc&sort=zzz')).page).toBe(1);
  });

  it('ページ数とページ番号（現在のページを中心に5件）', () => {
    expect(totalPages(0, 20)).toBe(1);
    expect(totalPages(41, 20)).toBe(3);
    expect(pageNumbers(1, 10)).toEqual([1, 2, 3, 4, 5]);
    expect(pageNumbers(5, 10)).toEqual([3, 4, 5, 6, 7]);
    expect(pageNumbers(10, 10)).toEqual([6, 7, 8, 9, 10]);
    expect(pageNumbers(2, 3)).toEqual([1, 2, 3]);
  });
});
