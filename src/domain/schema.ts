import type { ColumnDef } from './rowMapper';
import type {
  Book,
  HistoryDataRow,
  HistoryEntry,
  NotifiedRow,
  SettingRow,
  TableName,
  Work,
} from './types';

export const SHEET_NAMES: Record<TableName, string> = {
  works: '作品',
  books: '書籍',
  history: '履歴',
  historyData: '履歴データ',
  settings: '設定',
  notified: '通知済み',
};

/** 各テーブルの主キーとなるプロパティ名 */
export const TABLE_KEY_FIELDS = {
  works: ['id'],
  books: ['id'],
  history: ['id'],
  historyData: ['operationId', 'targetId'],
  settings: ['key'],
  notified: ['bookId', 'kind', 'targetDate'],
} as const satisfies Record<TableName, readonly string[]>;

export const WORK_COLUMNS: readonly ColumnDef<Work>[] = [
  { key: 'id', header: '作品ID', kind: 'text', required: true },
  { key: 'title', header: '作品タイトル', kind: 'text', required: true },
  { key: 'titleKana', header: 'ふりがな', kind: 'text' },
  { key: 'author', header: '作者', kind: 'text' },
  { key: 'publisher', header: '出版社', kind: 'text' },
  { key: 'status', header: 'ステータス', kind: 'text', required: true },
  { key: 'aliases', header: '別名・検索キーワード', kind: 'text' },
  { key: 'nextReleaseDate', header: '次回発売予定日', kind: 'text' },
  { key: 'nextReleaseVolume', header: '次回発売予定の巻数・巻名', kind: 'text' },
  { key: 'releaseNote', header: '発売情報メモ', kind: 'text' },
  { key: 'note', header: '作品メモ', kind: 'text' },
  { key: 'coverUrl', header: '表紙URL', kind: 'text' },
  { key: 'releaseCheckedOn', header: '発売情報確認日', kind: 'text' },
  { key: 'mergedInto', header: '統合先作品ID', kind: 'text' },
  { key: 'createdAt', header: '登録日時', kind: 'text', required: true },
  { key: 'updatedAt', header: '更新日時', kind: 'text', required: true },
  { key: 'version', header: '版数', kind: 'int', required: true },
  { key: 'deletedAt', header: '削除日時', kind: 'text' },
];

export const BOOK_COLUMNS: readonly ColumnDef<Book>[] = [
  { key: 'id', header: '書籍ID', kind: 'text', required: true },
  { key: 'workId', header: '作品ID', kind: 'text', required: true },
  { key: 'title', header: '書籍タイトル', kind: 'text', required: true },
  { key: 'volumeLabel', header: '巻数・巻名', kind: 'text' },
  { key: 'volumeNumber', header: '巻数（数値）', kind: 'decimal' },
  { key: 'manualOrder', header: '手動順', kind: 'int' },
  { key: 'isbn', header: 'ISBN', kind: 'text' },
  { key: 'releaseDate', header: '発売日', kind: 'text' },
  { key: 'prevReleaseDate', header: '前回発売日', kind: 'text' },
  { key: 'ownState', header: '所有状態', kind: 'text' },
  { key: 'note', header: 'メモ', kind: 'text' },
  { key: 'coverUrl', header: '表紙URL', kind: 'text' },
  { key: 'createdAt', header: '登録日時', kind: 'text', required: true },
  { key: 'updatedAt', header: '更新日時', kind: 'text', required: true },
  { key: 'version', header: '版数', kind: 'int', required: true },
  { key: 'deletedAt', header: '削除日時', kind: 'text' },
];

export const HISTORY_COLUMNS: readonly ColumnDef<HistoryEntry>[] = [
  { key: 'id', header: '操作ID', kind: 'text', required: true },
  { key: 'kind', header: '種別', kind: 'text', required: true },
  { key: 'executedAt', header: '実行日時', kind: 'text', required: true },
  { key: 'summary', header: '概要', kind: 'text', required: true },
  { key: 'undoneAt', header: '取り消し日時', kind: 'text' },
];

export const HISTORY_DATA_COLUMNS: readonly ColumnDef<HistoryDataRow>[] = [
  { key: 'operationId', header: '操作ID', kind: 'text', required: true },
  { key: 'sheet', header: '対象シート', kind: 'text', required: true },
  { key: 'targetId', header: '対象ID', kind: 'text', required: true },
  { key: 'before', header: '変更前の内容', kind: 'text' },
];

export const SETTING_COLUMNS: readonly ColumnDef<SettingRow>[] = [
  { key: 'key', header: 'キー', kind: 'text', required: true },
  { key: 'value', header: '値', kind: 'text', required: true },
  { key: 'updatedAt', header: '更新日時', kind: 'text', required: true },
];

export const NOTIFIED_COLUMNS: readonly ColumnDef<NotifiedRow>[] = [
  { key: 'bookId', header: '書籍ID', kind: 'text', required: true },
  { key: 'kind', header: '通知種別', kind: 'text', required: true },
  { key: 'targetDate', header: '通知対象日', kind: 'text', required: true },
  { key: 'notifiedAt', header: '通知日時', kind: 'text', required: true },
];

export const TABLES = Object.keys(SHEET_NAMES) as TableName[];

export const TABLE_COLUMNS = {
  works: WORK_COLUMNS,
  books: BOOK_COLUMNS,
  history: HISTORY_COLUMNS,
  historyData: HISTORY_DATA_COLUMNS,
  settings: SETTING_COLUMNS,
  notified: NOTIFIED_COLUMNS,
} as const;

/** 行の主キー文字列（複合キーは \u0000 で連結） */
export function keyOf(table: TableName, row: object): string {
  const r = row as Record<string, unknown>;
  return (TABLE_KEY_FIELDS[table] as readonly string[]).map((f) => String(r[f] ?? '')).join('\u0000');
}
