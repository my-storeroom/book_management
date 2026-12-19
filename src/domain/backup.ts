import { keyOf, TABLES, TABLE_KEY_FIELDS } from './schema';
import type { Snapshot, TableName } from './types';

export const BACKUP_APP = 'book-manager';
export const BACKUP_FORMAT = 1;

export interface BackupFile {
  app: typeof BACKUP_APP;
  formatVersion: number;
  exportedAt: string;
  data: Snapshot;
}

export function buildBackup(snapshot: Snapshot, now: string): BackupFile {
  return { app: BACKUP_APP, formatVersion: BACKUP_FORMAT, exportedAt: now, data: snapshot };
}

/** 例：本管理バックアップ_20261219_0930.json */
export function backupFileName(now: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `本管理バックアップ_${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}_${p(now.getHours())}${p(now.getMinutes())}.json`;
}

export type ParsedBackup =
  | { ok: true; backup: BackupFile; counts: { works: number; books: number } }
  | { ok: false; message: string };

type Row = Record<string, unknown>;

/** バックアップファイルを読み、形式と主キーを確かめる（復元の前の検査） */
export function parseBackup(text: string): ParsedBackup {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, message: 'ファイルを読み取れませんでした。本管理アプリのバックアップファイル（.json）を選んでください。' };
  }
  if (typeof json !== 'object' || json === null) return { ok: false, message: 'バックアップファイルの形式が正しくありません。' };
  const f = json as Partial<BackupFile>;
  if (f.app !== BACKUP_APP) return { ok: false, message: 'このファイルは、本管理アプリのバックアップではありません。' };
  if (typeof f.formatVersion !== 'number' || f.formatVersion > BACKUP_FORMAT) {
    return { ok: false, message: 'このバックアップは、新しい版のアプリで作られています。アプリを更新してから、もう一度お試しください。' };
  }
  if (typeof f.data !== 'object' || f.data === null) return { ok: false, message: 'バックアップの内容がありません。' };

  const data = f.data as unknown as Record<string, unknown>;
  const out: Record<string, Row[]> = {};
  for (const t of TABLES) {
    const rows = data[t];
    if (rows === undefined) { out[t] = []; continue; } // 古い版のバックアップに、ないシートがある場合
    if (!Array.isArray(rows)) return { ok: false, message: `バックアップの「${t}」の形式が正しくありません。` };
    const keyFields = TABLE_KEY_FIELDS[t] as readonly string[];
    for (const r of rows) {
      if (typeof r !== 'object' || r === null || keyFields.some((k) => !(r as Row)[k])) {
        return { ok: false, message: `バックアップの「${t}」に、読み取れない行があります。` };
      }
    }
    out[t] = rows as Row[];
  }

  const snapshot = out as unknown as Snapshot;
  return {
    ok: true,
    backup: { app: BACKUP_APP, formatVersion: f.formatVersion, exportedAt: typeof f.exportedAt === 'string' ? f.exportedAt : '', data: snapshot },
    counts: { works: snapshot.works.length, books: snapshot.books.length },
  };
}

export interface RestoreTable {
  /** バックアップの行（追加・上書きする） */
  upserts: Row[];
  /** 現在はあるが、バックアップにない行（削除する） */
  removes: Row[];
}

/** 現在のデータを、バックアップの内容にするための変更 */
export function planRestore(current: Snapshot, backup: Snapshot): Record<TableName, RestoreTable> {
  const plan = {} as Record<TableName, RestoreTable>;
  for (const t of TABLES) {
    const next = backup[t] as unknown as Row[];
    const keep = new Set(next.map((r) => keyOf(t, r)));
    plan[t] = {
      upserts: next,
      removes: (current[t] as unknown as Row[]).filter((r) => !keep.has(keyOf(t, r))),
    };
  }
  return plan;
}
