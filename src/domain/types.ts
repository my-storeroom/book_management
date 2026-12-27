// シート定義書（案）に対応するデータ型。
// 空欄は null、日付は 'YYYY-MM-DD'、日時は UTC の ISO 8601 文字列。

export const WORK_STATUSES = ['継続中', '完結', '休載・休刊', '打ち切り・終了', '不明', '単発'] as const;
export type WorkStatus = (typeof WORK_STATUSES)[number];

export const OWN_STATES = ['所有', '未所有'] as const;
export type OwnState = (typeof OWN_STATES)[number];

export const HISTORY_KINDS = ['統合', '分割', '移動'] as const;
export type HistoryKind = (typeof HISTORY_KINDS)[number];

export const NOTIFY_KINDS = ['7日前', '1日前', '当日'] as const;
export type NotifyKind = (typeof NOTIFY_KINDS)[number];

export interface Work {
  id: string;
  title: string;
  titleKana: string | null;
  author: string | null;
  publisher: string | null;
  status: WorkStatus;
  aliases: string | null; // 複数ある場合は '|' 区切り
  nextReleaseDate: string | null;
  nextReleaseVolume: string | null;
  releaseNote: string | null;
  note: string | null;
  coverUrl: string | null;
  releaseCheckedOn: string | null;
  mergedInto: string | null; // 統合先の作品ID
  createdAt: string;
  updatedAt: string;
  version: number;
  deletedAt: string | null;
}

export interface Book {
  id: string;
  workId: string;
  title: string;
  volumeLabel: string | null;
  volumeNumber: number | null;
  manualOrder: number | null;
  isbn: string | null; // ハイフンなし13桁
  releaseDate: string | null;
  prevReleaseDate: string | null;
  ownState: OwnState | null; // 空欄は未所有として扱う
  note: string | null;
  coverUrl: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
  deletedAt: string | null;
}

export interface HistoryEntry {
  id: string;
  kind: HistoryKind;
  executedAt: string;
  summary: string;
  undoneAt: string | null;
}

export interface HistoryDataRow {
  operationId: string;
  sheet: '作品' | '書籍';
  targetId: string;
  before: string | null; // 変更前の1行分のJSON。空欄はその操作で新規作成された行
}

export interface SettingRow {
  key: string;
  value: string;
  updatedAt: string;
}

export interface NotifiedRow {
  bookId: string;
  kind: NotifyKind;
  targetDate: string;
  notifiedAt: string;
}

export interface Snapshot {
  works: Work[];
  books: Book[];
  history: HistoryEntry[];
  historyData: HistoryDataRow[];
  settings: SettingRow[];
  notified: NotifiedRow[];
}

export type TableName = keyof Snapshot;
