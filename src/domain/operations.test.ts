import { describe, expect, it } from 'vitest';
import {
  applyOverwrite, defaultMergeFields, findDuplicates, overwriteChanges, planMerge, planMove, planSplit,
} from './operations';
import type { Book, Snapshot, Work } from './types';

const NOW = '2026-12-19T00:00:00Z';
const work = (id: string, over: Partial<Work> = {}): Work => ({
  id, title: `作品${id}`, titleKana: null, author: null, publisher: null, status: '継続中', aliases: null,
  nextReleaseDate: null, nextReleaseVolume: null, releaseNote: null, note: null, coverUrl: null,
  releaseCheckedOn: null, mergedInto: null, createdAt: '', updatedAt: '', version: 1, deletedAt: null, ...over,
});
const book = (id: string, workId: string, isbn: string | null = null, over: Partial<Book> = {}): Book => ({
  id, workId, title: `書籍${id}`, volumeLabel: id, volumeNumber: null, manualOrder: null, isbn, releaseDate: null,
  prevReleaseDate: null, ownState: '未所有', note: null, coverUrl: null, createdAt: '', updatedAt: '', version: 1, deletedAt: null, ...over,
});
const snap = (works: Work[], books: Book[]): Snapshot => ({ works, books, history: [], historyData: [], settings: [], notified: [] });
const ids = (xs: { id: string }[]) => xs.map((x) => x.id).sort();

describe('重複ISBN', () => {
  const s = snap([work('A'), work('B')], [book('a1', 'A', '111'), book('b1', 'B', '111'), book('b2', 'B', '222'), book('b3', 'B', '222')]);

  it('移動先と同じISBN、同時に移動する書籍どうしの同じISBNを見つける', () => {
    const d = findDuplicates(s, [s.books[1], s.books[2], s.books[3]], 'A');
    expect(d.map((x) => [x.book.id, x.existing.id, x.existingIsMoving])).toEqual([['b1', 'a1', false], ['b3', 'b2', true]]);
  });

  it('上書き：移動する書籍の情報で更新し、空欄は既存の値を残す。所有状態の変更も一覧に出す', () => {
    const ex = book('x', 'A', '1', { ownState: '未所有', note: '既存メモ', releaseDate: '2020-01-01' });
    const mv = book('y', 'B', '1', { ownState: '所有', note: null, releaseDate: null, title: '新しい題名' });
    const r = applyOverwrite(ex, mv);
    expect(r).toMatchObject({ id: 'x', workId: 'A', title: '新しい題名', ownState: '所有', note: '既存メモ', releaseDate: '2020-01-01' });
    expect(overwriteChanges(ex, mv).map((c) => c.label)).toEqual(['書籍タイトル', '巻数・巻名', '所有状態']);
  });
});

describe('planMove（書籍の移動）', () => {
  const s = snap([work('A'), work('B')], [book('a1', 'A', '111'), book('b1', 'B', '111'), book('b2', 'B', '222')]);

  it('重複のない書籍は、確認なしで移動する。ISBN・所有状態は維持される', () => {
    const p = planMove(s, { bookIds: ['b2'], toWorkId: 'A', decisions: {} }, NOW);
    expect(p.books).toHaveLength(1);
    expect(p.books[0]).toMatchObject({ id: 'b2', workId: 'A', isbn: '222' });
    expect(p.before.books[0].workId).toBe('B');
  });

  it('重複の扱いが未決定ならエラー', () => {
    expect(() => planMove(s, { bookIds: ['b1'], toWorkId: 'A', decisions: {} }, NOW)).toThrow();
  });

  it('取り消す：その書籍は移動しない（ほかの書籍だけ移る）', () => {
    const p = planMove(s, { bookIds: ['b1', 'b2'], toWorkId: 'A', decisions: { b1: 'cancel' } }, NOW);
    expect(ids(p.books)).toEqual(['b2']);
  });

  it('両方残す：重複したまま移動する', () => {
    const p = planMove(s, { bookIds: ['b1'], toWorkId: 'A', decisions: { b1: 'both' } }, NOW);
    expect(p.books[0]).toMatchObject({ id: 'b1', workId: 'A', deletedAt: null });
  });

  it('上書き：既存の書籍を更新し、移動する書籍はゴミ箱へ入る', () => {
    const p = planMove(s, { bookIds: ['b1'], toWorkId: 'A', decisions: { b1: 'overwrite' } }, NOW);
    expect(ids(p.books)).toEqual(['a1', 'b1']);
    expect(p.books.find((b) => b.id === 'b1')?.deletedAt).toBe(NOW);
    expect(p.before.books.map((b) => b.id).sort()).toEqual(['a1', 'b1']);
  });
});

describe('planMerge（作品の統合）', () => {
  const s = snap(
    [work('A', { title: 'Aの作品', note: 'Aメモ', nextReleaseDate: '2027-01-10', nextReleaseVolume: '6巻', author: '作者A', aliases: 'あ' }),
     work('B', { title: 'Bの作品', note: 'Bメモ', nextReleaseDate: '2027-03-05', nextReleaseVolume: '7巻', aliases: 'あ|い' }),
     work('C', { title: 'Cの作品', status: '完結' })],
    [book('a1', 'A', '1'), book('b1', 'B', '2'), book('b2', 'B', '3', { deletedAt: 'x' }), book('c1', 'C', '1')],
  );

  it('初期値：統合先のタイトル、遠い方の次回発売予定日、メモは --- で結合、別名はまとめる', () => {
    const f = defaultMergeFields(s.works[0], [s.works[1], s.works[2]]);
    expect(f.title).toBe('Aの作品');
    expect(f.nextReleaseDate).toBe('2027-03-05');
    expect(f.nextReleaseVolume).toBe('7巻');
    expect(f.note).toBe('Aメモ\n---\nBメモ');
    expect(f.aliases).toBe('あ|い');
    expect(f.status).toBe('継続中');
    expect(f.author).toBe('作者A');
  });

  it('統合元の書籍（削除済みを含む）が統合先に移り、統合元は一覧から隠れる', () => {
    const fields = defaultMergeFields(s.works[0], [s.works[1]]);
    const p = planMerge(s, { targetId: 'A', sourceWorkIds: ['B'], bookIds: [], fields, decisions: {} }, NOW);
    expect(ids(p.books)).toEqual(['b1', 'b2']);
    expect(p.books.every((b) => b.workId === 'A')).toBe(true);
    const b = p.works.find((w) => w.id === 'B');
    expect(b?.mergedInto).toBe('A');
    expect(p.works.find((w) => w.id === 'A')?.nextReleaseDate).toBe('2027-03-05');
    expect(ids(p.before.works)).toEqual(['A', 'B']);
  });

  it('ISBNが重複していて「取り消す」を選んだ書籍は統合元に残り、その作品は隠れない', () => {
    const fields = defaultMergeFields(s.works[0], [s.works[2]]);
    const p = planMerge(s, { targetId: 'A', sourceWorkIds: ['C'], bookIds: [], fields, decisions: { c1: 'cancel' } }, NOW);
    expect(p.books).toHaveLength(0);
    expect(p.works.find((w) => w.id === 'C')).toBeUndefined();
  });

  it('作品は残して、選んだ書籍だけを統合先へ移せる', () => {
    const fields = defaultMergeFields(s.works[0], []);
    const p = planMerge(s, { targetId: 'A', sourceWorkIds: [], bookIds: ['b1'], fields, decisions: {} }, NOW);
    expect(ids(p.books)).toEqual(['b1']);
    expect(p.works.map((w) => w.id)).toEqual(['A']);
  });

  it('タイトルが空・選択なしはエラー', () => {
    const fields = defaultMergeFields(s.works[0], []);
    expect(() => planMerge(s, { targetId: 'A', sourceWorkIds: [], bookIds: [], fields, decisions: {} }, NOW)).toThrow();
    expect(() => planMerge(s, { targetId: 'A', sourceWorkIds: ['B'], bookIds: [], fields: { ...fields, title: ' ' }, decisions: {} }, NOW)).toThrow();
  });
});

describe('planSplit（作品の分割）', () => {
  const s = snap([work('A', { nextReleaseDate: '2027-01-01', status: '継続中', releaseNote: 'メモ' })], [
    book('a1', 'A', '1', { ownState: '所有', note: '書籍メモ' }), book('a2', 'A', '2'), book('a3', 'A', '3'),
  ]);
  const newWork = { title: '新しい作品', titleKana: null, author: '作者', publisher: null, aliases: null, note: null };
  let n = 0;
  const newId = () => `new${++n}`;

  it('新しい作品は「発売日未定・不明・発売メモなし」。書籍のISBN・所有状態・メモは維持される', () => {
    const p = planSplit(s, { workId: 'A', newWork, bookIds: ['a1'] }, NOW, newId);
    const w = p.works[0];
    expect(w).toMatchObject({ title: '新しい作品', status: '不明', nextReleaseDate: null, releaseNote: null });
    expect(p.books[0]).toMatchObject({ id: 'a1', workId: w.id, isbn: '1', ownState: '所有', note: '書籍メモ' });
    expect(p.createdWorkIds).toEqual([w.id]);
    expect(p.before.works).toEqual([]); // 新規作成なので、操作前の行はない
    expect(p.before.books[0].workId).toBe('A');
  });

  it('元の作品に1冊も残らない分割、書籍の選択なし、タイトルなしはエラー', () => {
    expect(() => planSplit(s, { workId: 'A', newWork, bookIds: ['a1', 'a2', 'a3'] }, NOW, newId)).toThrow();
    expect(() => planSplit(s, { workId: 'A', newWork, bookIds: [] }, NOW, newId)).toThrow();
    expect(() => planSplit(s, { workId: 'A', newWork: { ...newWork, title: '' }, bookIds: ['a1'] }, NOW, newId)).toThrow();
  });
});
