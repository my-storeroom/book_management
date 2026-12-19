import { describe, expect, it } from 'vitest';
import { backupFileName, buildBackup, parseBackup, planRestore } from './backup';
import type { Snapshot } from './types';

const empty = (): Snapshot => ({ works: [], books: [], history: [], historyData: [], settings: [], notified: [] });
const snapshot = (): Snapshot => ({
  ...empty(),
  works: [{ id: 'w1', title: '作品' }, { id: 'w2', title: '別の作品' }] as unknown as Snapshot['works'],
  books: [{ id: 'b1', workId: 'w1', title: '本' }] as unknown as Snapshot['books'],
});

describe('backup', () => {
  it('バックアップを作って、そのまま読み戻せる', () => {
    const text = JSON.stringify(buildBackup(snapshot(), '2026-12-19T00:00:00Z'));
    const r = parseBackup(text);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.counts).toEqual({ works: 2, books: 1 });
      expect(r.backup.data.works).toHaveLength(2);
    }
  });

  it('ファイル名に、日付と時刻を入れる', () => {
    expect(backupFileName(new Date(2026, 11, 19, 9, 5))).toBe('本管理バックアップ_20261219_0905.json');
  });

  it('別のファイル・壊れたファイル・主キーのない行は、復元の前にはじく', () => {
    expect(parseBackup('これはJSONではない').ok).toBe(false);
    expect(parseBackup(JSON.stringify({ app: 'other', formatVersion: 1, data: {} })).ok).toBe(false);
    expect(parseBackup(JSON.stringify({ app: 'book-manager', formatVersion: 99, data: {} })).ok).toBe(false);
    const broken = { app: 'book-manager', formatVersion: 1, data: { works: [{ title: 'IDなし' }] } };
    expect(parseBackup(JSON.stringify(broken)).ok).toBe(false);
  });

  it('ないシートは、空として読む', () => {
    const r = parseBackup(JSON.stringify({ app: 'book-manager', formatVersion: 1, exportedAt: 'x', data: { works: [{ id: 'w1' }] } }));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.backup.data.books).toEqual([]);
  });

  it('復元：バックアップの行は上書き・追加、現在だけにある行は削除する', () => {
    const current = snapshot();
    const backup: Snapshot = { ...empty(), works: [{ id: 'w1', title: '古い題名' }, { id: 'w3', title: '消えていた作品' }] as unknown as Snapshot['works'] };
    const plan = planRestore(current, backup);
    expect(plan.works.upserts.map((r) => r.id)).toEqual(['w1', 'w3']);
    expect(plan.works.removes.map((r) => r.id)).toEqual(['w2']);
    expect(plan.books.removes.map((r) => r.id)).toEqual(['b1']);
  });
});
