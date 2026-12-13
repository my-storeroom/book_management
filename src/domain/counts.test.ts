import { describe, expect, it } from 'vitest';
import { countBooks } from './counts';
import type { Book } from './types';

function book(over: Partial<Book>): Book {
  return {
    id: 'b', workId: 'w', title: 't', volumeLabel: null, volumeNumber: null,
    manualOrder: null, isbn: null, releaseDate: null, prevReleaseDate: null,
    ownState: null, note: null, coverUrl: null, createdAt: '', updatedAt: '',
    version: 1, deletedAt: null, ...over,
  };
}

describe('countBooks', () => {
  const today = '2026-12-12';
  it('発売前と削除済みを含めず、空欄の発売日は発売済みとして数える', () => {
    const books = [
      book({ ownState: '所有', releaseDate: '2026-01-01' }),
      book({ ownState: null, releaseDate: '2026-12-12' }),
      book({ ownState: '所有', releaseDate: null }),
      book({ releaseDate: '2027-01-10' }),
      book({ ownState: '所有', deletedAt: '2026-12-01T00:00:00Z' }),
    ];
    expect(countBooks(books, today)).toEqual({ owned: 2, total: 3, unowned: 1 });
  });
});
