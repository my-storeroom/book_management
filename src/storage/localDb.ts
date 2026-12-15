import Dexie, { type Table } from 'dexie';
import type { Snapshot } from '../domain/types';
import { isEmptyChange } from './changes';
import type { ChangeSet } from './StorageAdapter';

/** 未保存の変更（復旧用）。保存先ごとに1件 */
export interface RecoveryRecord {
  targetId: string;
  pending: ChangeSet;
  baseRevision: string | null;
  savedAt: string;
}

/** 最後に読み込んだ・保存した内容（オフライン表示用）。保存先ごとに1件 */
export interface CacheRecord {
  targetId: string;
  snapshot: Snapshot;
  revision: string;
  cachedAt: string;
}

class LocalDb extends Dexie {
  // useDefineForClassFields の影響を避けるため declare を使う
  declare recovery: Table<RecoveryRecord, string>;
  declare cache: Table<CacheRecord, string>;

  constructor() {
    super('book-manager');
    this.version(1).stores({ recovery: 'targetId', cache: 'targetId' });
  }
}

const db = new LocalDb();

// IndexedDB が使えない環境（プライベートモード等）でもアプリ自体は動かす
export async function readRecovery(targetId: string): Promise<RecoveryRecord | undefined> {
  try { return await db.recovery.get(targetId); } catch { return undefined; }
}

export async function writeRecovery(
  targetId: string,
  pending: ChangeSet,
  baseRevision: string | null,
): Promise<void> {
  try {
    if (isEmptyChange(pending)) await db.recovery.delete(targetId);
    else await db.recovery.put({ targetId, pending, baseRevision, savedAt: new Date().toISOString() });
  } catch { /* 無視 */ }
}

export async function clearRecovery(targetId: string): Promise<void> {
  try { await db.recovery.delete(targetId); } catch { /* 無視 */ }
}

export async function readCache(targetId: string): Promise<CacheRecord | undefined> {
  try { return await db.cache.get(targetId); } catch { return undefined; }
}

export async function writeCache(targetId: string, snapshot: Snapshot, revision: string): Promise<void> {
  try { await db.cache.put({ targetId, snapshot, revision, cachedAt: new Date().toISOString() }); } catch { /* 無視 */ }
}
