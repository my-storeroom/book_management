import { SHEET_FILE_NAME, SPREADSHEET_ID_KEY } from '../../config';
import type { Cell, ColumnDef } from '../../domain/rowMapper';
import { ensureHeaders, rowToObject } from '../../domain/rowMapper';
import { SHEET_NAMES, TABLES, TABLE_COLUMNS, TABLE_KEY_FIELDS } from '../../domain/schema';
import type { Snapshot, TableName } from '../../domain/types';
import type { ChangeSet, Conflict, LoadResult, SaveResult, StorageAdapter } from '../StorageAdapter';
import {
  ApiError,
  NetworkError,
  addSheets,
  addRows,
  appendValues,
  batchGetValues,
  batchUpdateValues,
  createSpreadsheet,
  deleteRows,
  findSpreadsheets,
  getRevision,
  getSheetProps,
  type DeleteRowsRequest,
  type RangeValues,
  type SheetFileInfo,
} from './api';
import { AuthError, getAccessToken } from './auth';
import { isBlankRow, planTableSave, rowsToAdd, type TablePlan } from './plan';

type Obj = Record<string, unknown>;

const a1 = (table: TableName, range: string) => `'${SHEET_NAMES[table]}'!${range}`;
const columnsOf = (t: TableName) => TABLE_COLUMNS[t] as unknown as readonly ColumnDef<Obj>[];
const keyFieldsOf = (t: TableName) => TABLE_KEY_FIELDS[t] as readonly string[];

interface TableRead {
  headerRow: string[];
  dataRows: Cell[][];
}

export class GoogleSheetsAdapter implements StorageAdapter {
  readonly kind = 'sheets' as const;
  private spreadsheetId: string | null = localStorage.getItem(SPREADSHEET_ID_KEY);
  private sheetIds: Map<string, number> | null = null;
  /** シートごとの行数（足りなくなる前に、増やすために覚えておく） */
  private rowCounts = new Map<string, number>();

  getTargetId(): string | null {
    return this.spreadsheetId;
  }

  isConnected(): boolean {
    return this.spreadsheetId !== null;
  }

  private setTarget(id: string | null): void {
    this.spreadsheetId = id;
    this.sheetIds = null;
    if (id) localStorage.setItem(SPREADSHEET_ID_KEY, id);
    else localStorage.removeItem(SPREADSHEET_ID_KEY);
  }

  forget(): void {
    this.setTarget(null);
  }

  private requireId(): string {
    if (!this.spreadsheetId) throw new Error('保存先が設定されていません。');
    return this.spreadsheetId;
  }

  async connect(): Promise<void> {
    await getAccessToken(true);
    if (!this.spreadsheetId) return;
    try {
      await getRevision(this.spreadsheetId);
    } catch (e) {
      if (e instanceof ApiError && (e.status === 403 || e.status === 404)) this.forget();
      else throw e;
    }
  }

  /** このアプリが作成済みの「本管理データ」を探す（別端末で作ったものを使う場合） */
  findSpreadsheets(): Promise<SheetFileInfo[]> {
    return findSpreadsheets(SHEET_FILE_NAME);
  }

  useSpreadsheet(id: string): void {
    this.setTarget(id);
  }

  /** 新しいスプレッドシートを作り、保存先に設定する */
  async createSpreadsheet(): Promise<string> {
    const id = await createSpreadsheet(
      SHEET_FILE_NAME,
      TABLES.map((t) => SHEET_NAMES[t]),
    );
    this.setTarget(id);
    await batchUpdateValues(
      id,
      TABLES.map((t) => ({ range: a1(t, 'A1'), values: [columnsOf(t).map((c) => c.header)] })),
    );
    return id;
  }

  private async ensureSheets(): Promise<Map<string, number>> {
    if (this.sheetIds) return this.sheetIds;
    const id = this.requireId();
    let props = await getSheetProps(id);
    const missing = TABLES.map((t) => SHEET_NAMES[t]).filter((n) => !props.some((p) => p.title === n));
    if (missing.length) {
      await addSheets(id, missing);
      props = await getSheetProps(id);
    }
    this.sheetIds = new Map(props.map((p) => [p.title, p.sheetId]));
    this.rowCounts = new Map(props.map((p) => [p.title, p.rowCount]));
    return this.sheetIds;
  }

  /** 指定テーブルを読み、足りないヘッダーがあれば補う */
  private async readTables(tables: TableName[]): Promise<Map<TableName, TableRead>> {
    const id = this.requireId();
    const values = await batchGetValues(
      id,
      tables.map((t) => a1(t, 'A:ZZ')),
    );
    const out = new Map<TableName, TableRead>();
    const headerWrites: RangeValues[] = [];
    tables.forEach((t, i) => {
      const rows = values[i];
      const current = (rows[0] ?? []).map((c) => String(c ?? ''));
      const { headerRow, added } = ensureHeaders(columnsOf(t), current);
      if (added.length) headerWrites.push({ range: a1(t, 'A1'), values: [headerRow] });
      out.set(t, { headerRow, dataRows: rows.slice(1) });
    });
    if (headerWrites.length) await batchUpdateValues(id, headerWrites);
    return out;
  }

  getRemoteRevision(): Promise<string> {
    return getRevision(this.requireId());
  }

  async load(): Promise<LoadResult> {
    const id = this.requireId();
    await this.ensureSheets();
    // 読み込みの前に版を取る（読み込み中に他で更新されても、次の保存で気づける）
    const revision = await getRevision(id);
    const read = await this.readTables(TABLES);

    const snapshot: Record<string, unknown[]> = {};
    for (const t of TABLES) {
      const { headerRow, dataRows } = read.get(t)!;
      const keyFields = keyFieldsOf(t);
      const rows: unknown[] = [];
      for (const cells of dataRows) {
        if (isBlankRow(cells)) continue;
        const obj = rowToObject<Obj>(columnsOf(t), headerRow, cells);
        if (keyFields.some((f) => !obj[f])) continue;
        rows.push(obj);
      }
      snapshot[t] = rows;
    }
    return { snapshot: snapshot as unknown as Snapshot, revision };
  }

  async save(changes: ChangeSet, baseRevision: string): Promise<SaveResult> {
    try {
      return await this.saveInner(changes, baseRevision);
    } catch (e) {
      return toFailure(e);
    }
  }

  private async saveInner(changes: ChangeSet, baseRevision: string): Promise<SaveResult> {
    const id = this.requireId();
    const touched = TABLES.filter((t) => {
      const c = changes[t];
      return c !== undefined && (c.upserts.length > 0 || c.removeKeys.length > 0);
    });
    if (touched.length === 0) return { ok: true, revision: baseRevision, remoteChanged: false };

    const sheetIds = await this.ensureSheets();
    const read = await this.readTables(touched);

    const plans = new Map<TableName, TablePlan>();
    const conflicts: Conflict[] = [];
    for (const t of touched) {
      const { headerRow, dataRows } = read.get(t)!;
      const change = changes[t]!;
      const plan = planTableSave({
        table: t,
        columns: columnsOf(t),
        keyFields: keyFieldsOf(t),
        headerRow,
        dataRows,
        upserts: change.upserts as unknown as Obj[],
        removeKeys: change.removeKeys,
        bases: change.bases as unknown as Record<string, Obj | null> | undefined,
      });
      plans.set(t, plan);
      conflicts.push(...plan.conflicts);
    }
    // 競合が1件でもあれば、何も書き込まない
    if (conflicts.length) return { ok: false, reason: 'conflict', conflicts };

    const updates: RangeValues[] = [];
    for (const [t, plan] of plans) {
      for (const u of plan.updates) updates.push({ range: a1(t, `A${u.rowNumber}`), values: [u.values] });
    }
    if (updates.length) await batchUpdateValues(id, updates);

    for (const [t, plan] of plans) {
      if (!plan.appends.length) continue;
      // 行数が足りなくなりそうなときは、先に、シートの行を増やす
      const title = SHEET_NAMES[t];
      const sheetId = sheetIds.get(title);
      const used = read.get(t)!.dataRows.length + 1; // 見出しを含む
      const add = rowsToAdd(used, plan.appends.length, this.rowCounts.get(title) ?? 1000);
      if (add > 0 && sheetId !== undefined) {
        await addRows(id, sheetId, add);
        this.rowCounts.set(title, (this.rowCounts.get(title) ?? 1000) + add);
      }
      await appendValues(id, a1(t, 'A:A'), plan.appends);
    }

    const deletes: DeleteRowsRequest[] = [];
    for (const [t, plan] of plans) {
      const sheetId = sheetIds.get(SHEET_NAMES[t]);
      if (sheetId === undefined) continue;
      for (const rowNumber of plan.deleteRowNumbers) {
        deletes.push({
          deleteDimension: { range: { sheetId, dimension: 'ROWS', startIndex: rowNumber - 1, endIndex: rowNumber } },
        });
      }
    }
    if (deletes.length) {
      await deleteRows(id, deletes);
      for (const [t, plan] of plans) {
        const title = SHEET_NAMES[t];
        const n = this.rowCounts.get(title);
        if (n !== undefined) this.rowCounts.set(title, n - plan.deleteRowNumbers.length); // 行を削除すると、シートの行数も減る
      }
    }

    // 競合は、行ごとの版数・内容の比較で検知するので、保存先の更新日時の確認はしない（通信量を減らす）
    return { ok: true, revision: baseRevision, remoteChanged: false };
  }
}

function toFailure(e: unknown): SaveResult {
  if (e instanceof AuthError) return { ok: false, reason: 'auth', message: e.message };
  if (e instanceof NetworkError) return { ok: false, reason: 'offline', message: e.message };
  if (e instanceof ApiError) {
    if (e.status === 401 || e.status === 403) {
      return { ok: false, reason: 'auth', message: '保存先にアクセスできません。再接続してください。' };
    }
    return { ok: false, reason: 'unknown', message: `保存に失敗しました（${e.status}）。${e.message}` };
  }
  return { ok: false, reason: 'unknown', message: e instanceof Error ? e.message : '保存に失敗しました。' };
}
