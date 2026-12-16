import { describe, expect, it } from 'vitest';
import { buildRegistration, differences, workKana, type DraftItem } from './registration';
import type { Book, Snapshot, Work } from './types';

let n = 0;
const newId = () => `id${++n}`;
const now = '2026-12-15T00:00:00Z';

const work = (over: Partial<Work>): Work => ({
  id: 'w1', title: 'ゆるキャン△', titleKana: null, author: null, publisher: null, status: '継続中', aliases: null,
  nextReleaseDate: null, nextReleaseVolume: null, releaseNote: null, note: null, coverUrl: null,
  releaseCheckedOn: null, mergedInto: null, createdAt: '', updatedAt: '', version: 1, deletedAt: null, ...over,
});
const book = (over: Partial<Book>): Book => ({
  id: 'b1', workId: 'w1', title: 'ゆるキャン△ 1', volumeLabel: '1', volumeNumber: 1, manualOrder: null,
  isbn: '9784000000001', releaseDate: '2020-01-01', prevReleaseDate: null, ownState: '未所有', note: null, coverUrl: null,
  createdAt: '', updatedAt: '', version: 1, deletedAt: null, ...over,
});
const snap = (works: Work[], books: Book[]): Snapshot =>
  ({ works, books, history: [], historyData: [], settings: [], notified: [] });
const item = (over: Partial<DraftItem>): DraftItem => ({
  id: 'i', isbn: '9784000000002', title: 'ゆるキャン△ 2', volumeLabel: '2', releaseDate: null, ownState: '所有',
  note: null, author: 'あfろ', publisher: '芳文社', coverUrl: null, titleKana: null, workChoice: { mode: 'auto' }, ...over,
});

describe('buildRegistration', () => {
  it('既存の作品に一致すれば、その作品に書籍を追加する', () => {
    const p = buildRegistration([item({})], snap([work({})], []), now, newId);
    expect(p.newWorks).toHaveLength(0);
    expect(p.newBooks[0]).toMatchObject({ workId: 'w1', volumeLabel: '2', volumeNumber: 2, ownState: '所有' });
  });

  it('一致しなければ新規作品を作り、同じ作品名の項目は1つにまとめる', () => {
    const items = [
      item({ id: 'a', isbn: '9784000000010', title: '新作 1', volumeLabel: '1' }),
      item({ id: 'b', isbn: '9784000000027', title: '新作 2', volumeLabel: '2' }),
    ];
    const p = buildRegistration(items, snap([], []), now, newId);
    expect(p.newWorks).toHaveLength(1);
    expect(p.newWorks[0]).toMatchObject({ title: '新作', status: '不明', author: 'あfろ' });
    expect(p.newBooks.map((b) => b.workId)).toEqual([p.newWorks[0].id, p.newWorks[0].id]);
  });

  it('登録先を手動で選んだ場合はそれに従う（既存・新規）', () => {
    const s = snap([work({}), work({ id: 'w2', title: '別の作品' })], []);
    expect(buildRegistration([item({ workChoice: { mode: 'existing', workId: 'w2' } })], s, now, newId).newBooks[0].workId).toBe('w2');
    const p = buildRegistration([item({ workChoice: { mode: 'new', title: '自分で付けた名前' } })], s, now, newId);
    expect(p.newWorks[0].title).toBe('自分で付けた名前');
  });

  it('同じISBNが登録済みなら、決定なしではエラー', () => {
    const s = snap([work({})], [book({})]);
    expect(() => buildRegistration([item({ isbn: '9784000000001' })], s, now, newId)).toThrow();
  });

  it('重複の扱い：所有に変更＋情報更新 / 登録しない / 重複として登録', () => {
    const s = snap([work({})], [book({})]);
    const base = { isbn: '9784000000001', title: 'ゆるキャン△ 1 新装版', releaseDate: '2021-02-03' };

    const set = buildRegistration([item({ ...base, dupDecision: { action: 'setOwned', updateFields: ['title', 'releaseDate'] } })], s, now, newId);
    expect(set.updatedBooks[0]).toMatchObject({ ownState: '所有', title: 'ゆるキャン△ 1 新装版', releaseDate: '2021-02-03', prevReleaseDate: '2020-01-01' });
    expect(set.newBooks).toHaveLength(0);

    const skip = buildRegistration([item({ ...base, dupDecision: { action: 'skip', updateFields: [] } })], s, now, newId);
    expect(skip.updatedBooks).toHaveLength(0);
    expect(skip.skipped).toBe(1);

    const dup = buildRegistration([item({ ...base, dupDecision: { action: 'register', updateFields: [] } })], s, now, newId);
    expect(dup.newBooks).toHaveLength(1);
  });
});

describe('differences', () => {
  it('取得した情報との違いを項目で返す', () => {
    expect(differences(book({}), item({ title: 'ゆるキャン△ 1', volumeLabel: '1', releaseDate: '2020-01-01' }))).toEqual([]);
    expect(differences(book({}), item({ title: '別', volumeLabel: '一', releaseDate: '2021-01-01' }))).toEqual(['title', 'volumeLabel', 'releaseDate']);
  });
});

describe('workKana', () => {
  it('空白を取りひらがなにそろえる。数字を含む読みは使わない', () => {
    expect(workKana('ヨウコソ ジツリョク')).toBe('ようこそじつりょく');
    expect(workKana('ゆるキャン 1')).toBeNull();
    expect(workKana(null)).toBeNull();
  });
});
