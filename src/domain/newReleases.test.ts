import { describe, expect, it } from 'vitest';
import { checkTargets, findNewReleases, pickCheckBatch } from './newReleases';
import type { RawSeriesItem } from './series';
import type { Book, Snapshot, Work } from './types';

const TODAY = '2026-12-20';
const NOW = '2026-12-20T00:00:00Z';
const work = (id: string, over: Partial<Work> = {}): Work => ({
  id, title: 'この素晴らしい世界に祝福を!', titleKana: null, author: null, publisher: null, status: '継続中', aliases: null,
  nextReleaseDate: null, nextReleaseVolume: null, releaseNote: null, note: null, coverUrl: null,
  releaseCheckedOn: null, mergedInto: null, createdAt: '', updatedAt: '', version: 1, deletedAt: null, ...over,
});
const book = (id: string, workId: string, volumeNumber: number | null, isbn: string | null, over: Partial<Book> = {}): Book => ({
  id, workId, title: `書籍${id}`, volumeLabel: volumeNumber === null ? null : String(volumeNumber), volumeNumber, manualOrder: null,
  isbn, releaseDate: null, prevReleaseDate: null, ownState: '所有', note: null, coverUrl: null, createdAt: '', updatedAt: '',
  version: 1, deletedAt: null, ...over,
});
const snap = (works: Work[], books: Book[]): Snapshot => ({ works, books, history: [], historyData: [], settings: [], notified: [] });
const raw = (volume: string, isbn: string, issued: string | null, over: Partial<RawSeriesItem> = {}): RawSeriesItem => ({
  title: 'この素晴らしい世界に祝福を!', volume, isbnRaw: isbn, issued, author: '暁なつめ', publisher: 'KADOKAWA', ...over,
});

describe('checkTargets / pickCheckBatch', () => {
  it('継続中・休載・休刊・不明の作品だけが対象（完結・打ち切り・終了、削除済み、統合済みは対象外）', () => {
    const s = snap([
      work('a'), work('b', { status: '休載・休刊' }), work('c', { status: '不明' }),
      work('d', { status: '完結' }), work('e', { status: '打ち切り・終了' }), work('f', { deletedAt: 'x' }), work('g', { mergedInto: 'a' }),
    ], []);
    expect(checkTargets(s).map((w) => w.id)).toEqual(['a', 'b', 'c']);
  });

  it('確認が古い順（未確認が先）に、間隔が空いたものを、件数の上限まで選ぶ', () => {
    const targets = [work('a', { title: 'A' }), work('b', { title: 'B' }), work('c', { title: 'C' }), work('d', { title: 'D' })];
    const last = { a: '2026-12-19T00:00:00Z', b: '2026-12-20T00:00:00Z', c: '2026-12-10T00:00:00Z' }; // d は未確認
    const now = new Date('2026-12-20T00:00:00Z');
    expect(pickCheckBatch(targets, last, now, 10).map((w) => w.id)).toEqual(['d', 'c', 'a']); // b は確認したばかり
    expect(pickCheckBatch(targets, last, now, 2).map((w) => w.id)).toEqual(['d', 'c']);
    expect(pickCheckBatch(targets, last, now, 10, true).map((w) => w.id)).toEqual(['d', 'c', 'a', 'b']); // 手動は間隔を無視
  });

  it('確認に失敗した作品は、次回は後ろに回る（同じ作品で止まり続けない）', () => {
    const targets = [work('a', { title: 'A' }), work('b', { title: 'B' }), work('c', { title: 'C' })];
    const now = new Date('2026-12-20T00:00:00Z');
    // a は、先に試して失敗した（確認はできていない）。b・c は、まだ試していない
    const attempted = { a: '2026-12-20T00:00:00Z' };
    expect(pickCheckBatch(targets, {}, now, 10, false, attempted).map((w) => w.id)).toEqual(['b', 'c', 'a']);
    expect(pickCheckBatch(targets, {}, now, 1, false, attempted).map((w) => w.id)).toEqual(['b']);
  });
});

describe('findNewReleases', () => {
  const w = work('w1');
  const s = snap([w], [book('b16', 'w1', 16, '9784041095423'), book('b17', 'w1', 17, '9784041095430')]);

  it('登録済みの最大の巻より大きい巻と、未来の日付の本を、新刊として選ぶ', () => {
    const items = [
      raw('17', '9784041095430', '2024-01'), // 登録済み
      raw('18', '9784065192825', '2025-06'), // 新しい巻（過去の日付でも、巻が新しい）
      raw('3', '9784003101018', '2017-01'), // 古い巻（登録していないだけ）→ 対象外
    ];
    const r = findNewReleases(w, items, s, TODAY, NOW);
    expect(r.map((c) => c.volumeLabel)).toEqual(['18']);
    expect(r[0]).toMatchObject({ workId: 'w1', isbn: '9784065192825', releaseDate: '2025-06-01', dateIsApprox: true });
  });

  it('未来の日付の本は、巻数が分からなくても新刊として選ぶ', () => {
    const r = findNewReleases(w, [raw('1', '9784065192825', '2027-02-10')], snap([w], []), TODAY, NOW);
    expect(r).toHaveLength(1);
  });

  it('削除済みの書籍のISBN、別タイトル、同じ巻の2冊目は、新刊にしない', () => {
    const s2 = snap([w], [book('b17', 'w1', 17, '9784041095430'), book('x', 'w1', null, '9784065192825', { deletedAt: 'x' })]);
    const items = [
      raw('18', '9784065192825', '2027-02'), // ゴミ箱にある書籍のISBN
      raw('18', '9784003101018', '2027-03', { title: '全く別の本' }),
    ];
    expect(findNewReleases(w, items, s2, TODAY, NOW)).toEqual([]);
  });
});
