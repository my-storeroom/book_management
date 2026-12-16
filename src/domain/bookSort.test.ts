import { describe, expect, it } from 'vitest';
import { sortBooks } from './bookSort';
import type { Book } from './types';

const b = (id: string, volumeNumber: number | null, releaseDate: string | null, over: Partial<Book> = {}): Book => ({
  id, workId: 'w', title: id, volumeLabel: null, volumeNumber, manualOrder: null, isbn: null, releaseDate,
  prevReleaseDate: null, ownState: null, note: null, coverUrl: null, createdAt: '', updatedAt: '',
  version: 1, deletedAt: null, ...over,
});
const ids = (x: Book[]) => x.map((i) => i.id);

describe('sortBooks', () => {
  const books = [b('番外編', null, '2020-01-01'), b('4', 4, null), b('2.5', 2.5, '2021-01-01'), b('1', 1, '2022-01-01'), b('2', 2, '2020-06-01')];

  it('巻数順：数値順（小数も）、数字でない巻名は後ろ', () => {
    expect(ids(sortBooks(books, 'volume'))).toEqual(['1', '2', '2.5', '4', '番外編']);
  });
  it('発売日順：空欄は後ろ', () => {
    expect(ids(sortBooks(books, 'release'))).toEqual(['番外編', '2', '2.5', '1', '4']);
  });
  it('数字でない巻名は、手動の並び順があればそれに従う', () => {
    const x = [b('B', null, null, { manualOrder: 2 }), b('A', null, null, { manualOrder: 1 }), b('C', null, null)];
    expect(ids(sortBooks(x, 'volume'))).toEqual(['A', 'B', 'C']);
  });
});
