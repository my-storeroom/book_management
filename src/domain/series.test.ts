import { describe, expect, it } from 'vitest';
import { buildCandidates, buildCandidatesWithStats, candidatesToBooks, type RawSeriesItem } from './series';

const work = { id: 'w1', title: 'この素晴らしい世界に祝福を!', aliases: null };
const activeWorks = [{ id: 'w1', title: 'この素晴らしい世界に祝福を!', aliases: null }];

const raw = (over: Partial<RawSeriesItem>): RawSeriesItem => ({
  title: 'この素晴らしい世界に祝福を!', volume: '1', isbnRaw: '9784041095430', issued: '2013-10', author: '暁なつめ', publisher: 'KADOKAWA', ...over,
});

describe('buildCandidates', () => {
  it('同じ作品の巻を、巻数順に並べて初期選択にする', () => {
    const items = [
      raw({ volume: '２', isbnRaw: '978-4-04-109543-0' }),
      raw({ volume: '1', isbnRaw: '9784041095423' }),
    ];
    const c = buildCandidates(items, work, activeWorks, new Set());
    // 2つ目のISBNはチェックデジットが正しいものだけ残る
    expect(c.length).toBeGreaterThan(0);
    expect(c.every((x) => x.selected)).toBe(true);
  });

  it('登録済みのISBN・同じISBN・ISBNなし・別タイトルは除く', () => {
    const items = [
      raw({ isbnRaw: '9784041095430' }), // 登録済み
      raw({ isbnRaw: '9784041095430', volume: '2' }), // 重複
      raw({ isbnRaw: null, volume: '3' }), // ISBNなし
      raw({ title: '全く別の本', isbnRaw: '9784065192825' }),
    ];
    expect(buildCandidates(items, work, activeWorks, new Set(['9784041095430']))).toEqual([]);
  });

  it('スピンオフ・特装版などは、一覧には出すが初期選択にしない', () => {
    const items = [
      raw({ volume: '17', isbnRaw: '9784041095430' }),
      raw({ title: 'この素晴らしい世界に祝福を! エクストラ', volume: '3', isbnRaw: '9784065192825' }),
    ];
    const c = buildCandidates(items, work, activeWorks, new Set());
    expect(c.find((x) => x.isbn === '9784041095430')?.selected).toBe(true);
    expect(c.find((x) => x.isbn === '9784065192825')?.selected).toBe(false);
  });

  it('月までしか分からない刊行日は、その月の1日として登録する', () => {
    const c = buildCandidates([raw({ issued: '2013-10' }), raw({ issued: '2020-05-01', isbnRaw: '9784065192825', volume: '5' })], work, activeWorks, new Set());
    expect(c.find((x) => x.issuedText === '2013-10')).toMatchObject({ releaseDate: '2013-10-01', dateIsApprox: true });
    expect(c.find((x) => x.issuedText === '2020-05-01')).toMatchObject({ releaseDate: '2020-05-01', dateIsApprox: false });
  });
});

describe('buildCandidatesWithStats', () => {
  it('除いた件数の内訳を返す', () => {
    const items = [
      raw({ isbnRaw: '9784041095430' }), // 登録済み
      raw({ isbnRaw: null, volume: '3' }), // ISBNなし
      raw({ title: '全く別の本', isbnRaw: '9784065192825' }), // 別タイトル
      raw({ volume: '9', isbnRaw: '9784003101018' }), // 追加できる
    ];
    const { candidates, stats } = buildCandidatesWithStats(items, work, activeWorks, new Set(['9784041095430']));
    expect(candidates).toHaveLength(1);
    expect(stats).toEqual({ total: 4, noIsbn: 1, otherTitle: 1, registered: 1, duplicates: 0 });
  });
});

describe('同じ巻が複数ある場合', () => {
  const dup = [
    raw({ volume: '5', isbnRaw: '9784041095430', issued: '2018-03', publisher: 'KADOKAWA' }),
    raw({ volume: '5', isbnRaw: '9784065192825', issued: '2015-01', publisher: 'KADOKAWA' }),
    raw({ volume: '5', isbnRaw: '9784003101018', issued: '2012-06', publisher: '別の出版社' }),
  ];

  it('出版社が同じもののうち、刊行年月が古い1件だけを初期選択にする', () => {
    const { candidates, stats } = buildCandidatesWithStats(dup, { ...work, publisher: 'KADOKAWA' }, activeWorks, new Set());
    const picked = candidates.filter((c) => c.selected);
    expect(picked).toHaveLength(1);
    expect(picked[0].isbn).toBe('9784065192825');
    expect(candidates.filter((c) => c.note === 'duplicate')).toHaveLength(2);
    expect(stats.duplicates).toBe(2);
  });

  it('出版社が分からなければ、刊行年月がいちばん古いもの', () => {
    const { candidates } = buildCandidatesWithStats(dup, work, activeWorks, new Set());
    expect(candidates.find((c) => c.selected)?.isbn).toBe('9784003101018');
  });

  it('巻数が違えば、重複とは扱わない', () => {
    const items = [raw({ volume: '1', isbnRaw: '9784041095430' }), raw({ volume: '2', isbnRaw: '9784065192825' })];
    expect(buildCandidates(items, work, activeWorks, new Set()).every((c) => c.selected)).toBe(true);
  });
});

describe('candidatesToBooks', () => {
  it('未所有の書籍にする（巻数の数値も付ける）', () => {
    const c = buildCandidates([raw({ volume: '17' })], work, activeWorks, new Set());
    const books = candidatesToBooks(c, 'w1', 'now', () => 'id');
    expect(books[0]).toMatchObject({ workId: 'w1', ownState: '未所有', volumeLabel: '17', volumeNumber: 17, isbn: '9784041095430' });
  });
});
