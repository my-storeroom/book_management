import { describe, expect, it } from 'vitest';
import type { Snapshot } from '../domain/types';
import { applyChanges, isAlreadyApplied, isEmptyChange, mergePending } from './changes';
import type { ChangeSet } from './StorageAdapter';

const snap = (works: unknown[]): Snapshot =>
  ({ works, books: [], history: [], historyData: [], settings: [], notified: [] }) as unknown as Snapshot;
const change = (upserts: unknown[], removeKeys: string[] = []): ChangeSet =>
  ({ works: { upserts, removeKeys } }) as unknown as ChangeSet;

describe('changes', () => {
  it('空の変更を判定する', () => {
    expect(isEmptyChange({})).toBe(true);
    expect(isEmptyChange(change([]))).toBe(true);
    expect(isEmptyChange(change([{ id: 'a' }]))).toBe(false);
  });

  it('変更を反映する（更新・追加・削除）', () => {
    const base = snap([{ id: 'a', title: 'old' }, { id: 'b', title: 'x' }]);
    const next = applyChanges(base, change([{ id: 'a', title: 'new' }, { id: 'c', title: 'c' }], ['b']));
    expect(next.works).toEqual([{ id: 'a', title: 'new' }, { id: 'c', title: 'c' }]);
  });

  it('後の変更が同じ行の前の変更に勝つ', () => {
    const merged = mergePending(change([{ id: 'a', title: '1' }]), change([{ id: 'a', title: '2' }, { id: 'b', title: 'b' }]));
    expect((merged.works as unknown as { upserts: unknown[] }).upserts).toEqual([
      { id: 'a', title: '2' },
      { id: 'b', title: 'b' },
    ]);
  });

  it('保存先に反映済みの変更を判定する', () => {
    const remote = snap([{ id: 'a', title: 't', note: null }]);
    expect(isAlreadyApplied(remote, change([{ id: 'a', title: 't' }]))).toBe(true);
    expect(isAlreadyApplied(remote, change([{ id: 'a', title: 'changed' }]))).toBe(false);
    expect(isAlreadyApplied(remote, change([], ['a']))).toBe(false);
    expect(isAlreadyApplied(remote, change([], ['zzz']))).toBe(true);
  });
});
