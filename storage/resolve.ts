import { keyOf } from '../domain/schema';
import type { Snapshot } from '../domain/types';
import type { ChangeSet, Conflict, TableChange } from './StorageAdapter';

export type Choice = 'local' | 'remote';
type Row = Record<string, unknown>;

export interface ResolveState {
  snapshot: Snapshot;
  pending: ChangeSet;
}

/**
 * 競合1件の解決を、手元のデータ（snapshot）と未保存の変更（pending）に反映する。
 *  - remote：保存先の内容を採用。この端末の変更は捨てる（保存先で完全削除済みなら、行ごと消す）
 *  - local ：この端末の内容を採用。保存先の版の次の版として保存し直す（完全削除済みなら、新規行として作り直す）
 */
export function applyResolution(
  state: ResolveState,
  conflict: Conflict,
  choice: Choice,
  now: string,
): ResolveState {
  const t = conflict.table;
  const rows = [...(state.snapshot[t] as unknown as Row[])];
  const change = (state.pending[t] ?? { upserts: [], removeKeys: [] }) as unknown as TableChange<Row>;
  const upserts = change.upserts.filter((r) => keyOf(t, r) !== conflict.key);
  const bases = { ...(change.bases ?? {}) };
  const index = rows.findIndex((r) => keyOf(t, r) === conflict.key);
  const remote = conflict.remote as Row | null;

  if (choice === 'remote') {
    delete bases[conflict.key];
    if (remote) {
      if (index >= 0) rows[index] = remote;
      else rows.push(remote);
    } else if (index >= 0) {
      rows.splice(index, 1);
    }
  } else {
    const next: Row = {
      ...(conflict.local as Row),
      version: remote ? Number(remote.version) + 1 : 1,
      updatedAt: now,
    };
    upserts.push(next);
    bases[conflict.key] = remote; // 以降は、保存先の現在の値を「元の行」として比べる
    if (index >= 0) rows[index] = next;
    else rows.push(next);
  }

  return {
    snapshot: { ...state.snapshot, [t]: rows } as Snapshot,
    pending: { ...state.pending, [t]: { ...change, upserts, bases } } as ChangeSet,
  };
}
