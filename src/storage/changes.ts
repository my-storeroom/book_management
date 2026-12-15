import { TABLES, keyOf } from '../domain/schema';
import type { Snapshot, TableName } from '../domain/types';
import type { ChangeSet, TableChange } from './StorageAdapter';

type Row = Record<string, unknown>;

const rowsOf = (c: ChangeSet, t: TableName): TableChange<Row> | undefined =>
  c[t] as unknown as TableChange<Row> | undefined;

export function isEmptyChange(c: ChangeSet): boolean {
  return TABLES.every((t) => {
    const ch = rowsOf(c, t);
    return !ch || (ch.upserts.length === 0 && ch.removeKeys.length === 0);
  });
}

/** older に newer を重ねる（同じ行は newer が勝つ） */
export function mergePending(older: ChangeSet, newer: ChangeSet): ChangeSet {
  const out: Record<string, TableChange<Row>> = {};
  for (const t of TABLES) {
    const a = rowsOf(older, t);
    const b = rowsOf(newer, t);
    if (!a && !b) continue;
    const map = new Map<string, Row>();
    for (const r of a?.upserts ?? []) map.set(keyOf(t, r), r);
    for (const r of b?.upserts ?? []) map.set(keyOf(t, r), r);
    out[t] = {
      upserts: [...map.values()],
      removeKeys: [...new Set([...(a?.removeKeys ?? []), ...(b?.removeKeys ?? [])])],
      // 元の行は、最初に編集した時点のものを残す
      bases: { ...(b?.bases ?? {}), ...(a?.bases ?? {}) },
    };
  }
  return out as unknown as ChangeSet;
}

/** スナップショットに未保存の変更を反映した新しいスナップショットを返す */
export function applyChanges(snapshot: Snapshot, changes: ChangeSet): Snapshot {
  const out = { ...snapshot } as unknown as Record<string, Row[]>;
  for (const t of TABLES) {
    const ch = rowsOf(changes, t);
    if (!ch) continue;
    const rows = new Map<string, Row>();
    for (const r of snapshot[t] as unknown as Row[]) rows.set(keyOf(t, r), r);
    for (const r of ch.upserts) rows.set(keyOf(t, r), r);
    for (const k of ch.removeKeys) rows.delete(k);
    out[t] = [...rows.values()];
  }
  return out as unknown as Snapshot;
}

function sameRow(a: Row, b: Row): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    if ((a[k] ?? null) !== (b[k] ?? null)) return false;
  }
  return true;
}

/** 変更がすでに保存先に反映済みか（保存は成功していたが、記録が残っていた場合など） */
export function isAlreadyApplied(snapshot: Snapshot, changes: ChangeSet): boolean {
  for (const t of TABLES) {
    const ch = rowsOf(changes, t);
    if (!ch) continue;
    const remote = new Map<string, Row>();
    for (const r of snapshot[t] as unknown as Row[]) remote.set(keyOf(t, r), r);
    for (const u of ch.upserts) {
      const cur = remote.get(keyOf(t, u));
      if (!cur || !sameRow(cur, u)) return false;
    }
    for (const k of ch.removeKeys) {
      if (remote.has(k)) return false;
    }
  }
  return true;
}
