import { describe, expect, it } from 'vitest';
import type { Snapshot } from '../domain/types';
import { applyResolution } from './resolve';
import type { ChangeSet, Conflict } from './StorageAdapter';

const local = { id: 'b1', title: '手元', version: 2 };
const remote = { id: 'b1', title: '保存先', version: 3 };
const snapshot = { works: [], books: [local], history: [], historyData: [], settings: [], notified: [] } as unknown as Snapshot;
const pending = { books: { upserts: [local], removeKeys: [] } } as unknown as ChangeSet;
const conflict = (r: unknown): Conflict => ({ table: 'books', key: 'b1', base: null, local, remote: r });
const upserts = (p: ChangeSet) => (p.books as unknown as { upserts: Record<string, unknown>[] }).upserts;

describe('applyResolution', () => {
  it('保存先を採用：手元の行を置き換え、未保存の変更から外す', () => {
    const r = applyResolution({ snapshot, pending }, conflict(remote), 'remote', 'now');
    expect(r.snapshot.books).toEqual([remote]);
    expect(upserts(r.pending)).toEqual([]);
  });

  it('この端末を採用：保存先の版の次の版として保存し直す', () => {
    const r = applyResolution({ snapshot, pending }, conflict(remote), 'local', 'now');
    expect(upserts(r.pending)).toEqual([{ ...local, version: 4, updatedAt: 'now' }]);
    expect((r.snapshot.books as unknown as { version: number }[])[0].version).toBe(4);
  });

  it('保存先で完全削除済み：保存先を採用すると行が消え、この端末を採用すると新規行になる', () => {
    const a = applyResolution({ snapshot, pending }, conflict(null), 'remote', 'now');
    expect(a.snapshot.books).toEqual([]);
    const b = applyResolution({ snapshot, pending }, conflict(null), 'local', 'now');
    expect(upserts(b.pending)[0].version).toBe(1);
  });
});
