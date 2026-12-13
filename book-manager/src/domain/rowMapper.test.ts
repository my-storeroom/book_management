import { describe, expect, it } from 'vitest';
import { objectToRow, rowToObject, ensureHeaders } from './rowMapper';
import { BOOK_COLUMNS } from './schema';
import type { Book } from './types';

describe('rowMapper', () => {
  it('列の並びが違っていてもヘッダー名で読める', () => {
    const header = ['書籍タイトル', '書籍ID', '作品ID', '版数', 'ユーザー追加列'];
    const row = ['タイトル1', 'b1', 'w1', '3', 'メモ'];
    const book = rowToObject<Book>(BOOK_COLUMNS, header, row);
    expect(book.id).toBe('b1');
    expect(book.title).toBe('タイトル1');
    expect(book.version).toBe(3);
    expect(book.isbn).toBeNull();
  });

  it('知らない列は書き換えない（undefined）', () => {
    const header = ['書籍ID', 'ユーザー追加列', '版数'];
    const book = rowToObject<Book>(BOOK_COLUMNS, ['書籍ID', '版数'], ['b1', '2']);
    expect(objectToRow(BOOK_COLUMNS, header, book)).toEqual(['b1', undefined, 2]);
  });

  it('不足ヘッダーを末尾に足す', () => {
    const { headerRow, added } = ensureHeaders(BOOK_COLUMNS, ['書籍ID']);
    expect(headerRow[0]).toBe('書籍ID');
    expect(added.length).toBe(BOOK_COLUMNS.length - 1);
  });
});
