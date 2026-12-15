import type { Snapshot, TableName } from '../domain/types';

/** 保存先の実装（Google Sheets / Excel）が満たすインターフェース（案）。 */

export type SaveStatus = 'saved' | 'saving' | 'dirty' | 'offline' | 'error' | 'conflict';

export interface TableChange<T> {
  upserts: T[];
  /**
   * 編集を始める前の行（主キー文字列 → 元の行。新規行は null）。
   * 保存先の現在の値と比べて、版数を変えない外部の編集（シートの手作業など）を検知するために使う。
   */
  bases?: Record<string, T | null>;
  /** 物理削除する行の主キー（TABLE_KEY_FIELDS を '\u0000' で連結した文字列） */
  removeKeys: string[];
}

export type ChangeSet = { [K in TableName]?: TableChange<Snapshot[K][number]> };

export interface LoadResult {
  snapshot: Snapshot;
  /** 保存先の版を表す文字列。保存時に「この版を元にした変更」として渡す */
  revision: string;
}

export interface Conflict {
  table: TableName;
  key: string;
  base: unknown | null;
  local: unknown | null;
  remote: unknown | null;
}

export type SaveResult =
  | { ok: true; revision: string; remoteChanged: boolean }
  | { ok: false; reason: 'conflict'; conflicts: Conflict[] }
  | { ok: false; reason: 'offline' | 'auth' | 'unknown'; message?: string };

export interface StorageAdapter {
  readonly kind: 'sheets' | 'excel';
  /** 再接続（ログイン）。保存済みの保存先にアクセスできなければ、保存先の設定を破棄する */
  connect(): Promise<void>;
  /** 保存先（ファイル）が設定済みかどうか */
  isConnected(): boolean;
  load(): Promise<LoadResult>;
  /** 保存先の最新の版だけを軽く取得する（競合の事前検知用） */
  getRemoteRevision(): Promise<string>;
  /** baseRevision から先に保存先が変わっていたら、上書きせず conflict を返す */
  save(changes: ChangeSet, baseRevision: string): Promise<SaveResult>;
}
