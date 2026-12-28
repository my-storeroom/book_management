import { describe, expect, it } from 'vitest';
import type { ColumnDef } from '../../domain/rowMapper';
import { BOOK_COLUMNS, SETTING_COLUMNS } from '../../domain/schema';
import { planTableSave, rowsToAdd } from './plan';

const bookCols = BOOK_COLUMNS as unknown as readonly ColumnDef<Record<string, unknown>>[];
const settingCols = SETTING_COLUMNS as unknown as readonly ColumnDef<Record<string, unknown>>[];

const header = ['書籍ID', '作品ID', '書籍タイトル', '登録日時', '更新日時', '版数', 'ユーザー列'];
const row = (id: string, version: number, updatedAt = 'u1') => [id, 'w1', 't', 'c', updatedAt, String(version), '手書き'];
const book = (id: string, version: number, updatedAt = 'u2') => ({
  id, workId: 'w1', title: 't2', createdAt: 'c', updatedAt, version,
});

function plan(
  dataRows: (string | number)[][],
  upserts: Record<string, unknown>[],
  removeKeys: string[] = [],
  bases?: Record<string, Record<string, unknown> | null>,
) {
  return planTableSave({
    table: 'books', columns: bookCols, keyFields: ['id'], headerRow: header, dataRows, upserts, removeKeys, bases,
  });
}

describe('planTableSave', () => {
  it('版数が1つ進んでいれば更新し、知らない列の値は残す', () => {
    const p = plan([row('b1', 1)], [book('b1', 2)]);
    expect(p.conflicts).toHaveLength(0);
    expect(p.updates).toHaveLength(1);
    expect(p.updates[0].rowNumber).toBe(2);
    expect(p.updates[0].values[6]).toBe('手書き');
    expect(p.updates[0].values[2]).toBe('t2');
  });

  it('保存先が先に更新されていたら競合にして書き込まない', () => {
    const p = plan([row('b1', 3)], [book('b1', 2)]);
    expect(p.conflicts).toHaveLength(1);
    expect(p.updates).toHaveLength(0);
  });

  it('同じ版数・同じ更新日時の再送は競合にしない', () => {
    const p = plan([row('b1', 2, 'u2')], [book('b1', 2, 'u2')]);
    expect(p.conflicts).toHaveLength(0);
    expect(p.updates).toHaveLength(1);
  });

  it('新規行は追記し、保存先にない既存行（版数2以上）は競合にする', () => {
    expect(plan([], [book('b9', 1)]).appends).toHaveLength(1);
    expect(plan([], [book('b9', 2)]).conflicts).toHaveLength(1);
  });

  it('削除は行番号の大きい順で、空行は読み飛ばす', () => {
    const p = plan([row('b1', 1), [], row('b3', 1), row('b4', 1)], [], ['b1', 'b4'].map((k) => k));
    expect(p.deleteRowNumbers).toEqual([5, 2]);
  });

  it('版数が同じでも、元の行と内容が違えば（シートの手作業の編集）競合にする', () => {
    // 手元が読み込んだ時のタイトルは 'orig'。シート上は手作業で 't' に変わっている（版数は 1 のまま）
    const base = { id: 'b1', workId: 'w1', title: 'orig', createdAt: 'c', updatedAt: 'u1', version: 1 };
    const p = plan([row('b1', 1)], [book('b1', 2)], [], { b1: base });
    expect(p.conflicts).toHaveLength(1);
    expect(p.updates).toHaveLength(0);
  });

  it('元の行と保存先の内容が同じなら、競合にしない', () => {
    const base = { id: 'b1', workId: 'w1', title: 't', createdAt: 'c', updatedAt: 'u1', version: 1 };
    const p = plan([row('b1', 1)], [book('b1', 2)], [], { b1: base });
    expect(p.conflicts).toHaveLength(0);
    expect(p.updates).toHaveLength(1);
  });

  it('版数のないテーブルは競合判定をしない', () => {
    const p = planTableSave({
      table: 'settings', columns: settingCols, keyFields: ['key'],
      headerRow: ['キー', '値', '更新日時'], dataRows: [['k', 'old', 't']],
      upserts: [{ key: 'k', value: 'new', updatedAt: 't2' }], removeKeys: [],
    });
    expect(p.conflicts).toHaveLength(0);
    expect(p.updates[0].values).toEqual(['k', 'new', 't2']);
  });
});

describe('rowsToAdd（行数が足りなくなったときの自動追加）', () => {
  it('足りていれば、増やさない', () => {
    expect(rowsToAdd(10, 5, 1000)).toBe(0);
    expect(rowsToAdd(995, 5, 1000)).toBe(0); // ちょうど収まる
  });
  it('足りなければ、不足分＋余裕を増やす', () => {
    expect(rowsToAdd(998, 5, 1000)).toBe(3 + 500);
    expect(rowsToAdd(1000, 1, 1000, 100)).toBe(101);
  });
});
