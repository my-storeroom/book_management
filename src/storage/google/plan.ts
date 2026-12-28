import type { Cell, ColumnDef } from '../../domain/rowMapper';
import { objectToRow, rowToObject } from '../../domain/rowMapper';
import type { TableName } from '../../domain/types';
import type { Conflict } from '../StorageAdapter';

type Obj = Record<string, unknown>;

export interface RowWrite {
  rowNumber: number; // シート上の行番号（1始まり、ヘッダーが1行目）
  values: (string | number)[];
}

export interface TablePlan {
  updates: RowWrite[];
  appends: (string | number)[][];
  deleteRowNumbers: number[]; // 大きい順
  conflicts: Conflict[];
}

export interface PlanInput {
  table: TableName;
  columns: readonly ColumnDef<Obj>[];
  keyFields: readonly string[];
  headerRow: readonly string[];
  dataRows: readonly (readonly Cell[])[];
  upserts: readonly Obj[];
  removeKeys: readonly string[];
  /** 編集前の行（主キー文字列 → 行）。外部の編集の検知に使う */
  bases?: Readonly<Record<string, Obj | null>>;
}

/** 行の追加の余裕（足りなくなるたびに、少しずつ増やさないため、まとめて増やす） */
export const ROW_MARGIN = 500;

/**
 * 追記の前に、シートの行数が足りるかを確かめ、足りなければ、増やす行数を返す（足りていれば 0）。
 * usedRows：見出しを含む、使っている行数。appendCount：追記する行数。capacity：シートの行数。
 */
export function rowsToAdd(usedRows: number, appendCount: number, capacity: number, margin = ROW_MARGIN): number {
  const needed = usedRows + appendCount;
  return needed <= capacity ? 0 : needed - capacity + margin;
}

export function isBlankRow(cells: readonly Cell[]): boolean {
  return cells.every((c) => c === null || c === undefined || String(c) === '');
}

export function joinKey(obj: Obj, keyFields: readonly string[]): string {
  return keyFields.map((f) => String(obj[f] ?? '')).join('\u0000');
}

const IGNORED_FOR_CONTENT = new Set(['version', 'updatedAt']);

/** 版数・更新日時を除いて、内容が同じか */
export function sameContent(a: Obj, b: Obj): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    if (IGNORED_FOR_CONTENT.has(k)) continue;
    if ((a[k] ?? null) !== (b[k] ?? null)) return false;
  }
  return true;
}

function toWritable(c: Cell | undefined): string | number {
  if (c === null || c === undefined) return '';
  if (typeof c === 'number') return c;
  return String(c);
}

/**
 * 保存先の最新の内容（dataRows）と変更内容を突き合わせ、書き込み計画を作る。
 *
 * 競合の判定（版数列を持つ作品・書籍のみ）：
 *  - 保存先の版数が「手元の版数 - 1」でなければ、他で更新されたとみなす
 *  - 編集前の行（bases）と保存先の現在の内容が違えば、シートの手作業など外部で編集されたとみなす
 *  - 手元の版数・更新日時が保存先と同じなら、再送とみなして競合にしない
 *  - 保存先に行がないのに版数が2以上なら、他で完全削除されたとみなす
 */
export function planTableSave(input: PlanInput): TablePlan {
  const { table, columns, keyFields, headerRow, dataRows, upserts, removeKeys, bases } = input;

  const existing = new Map<string, { rowNumber: number; cells: readonly Cell[]; obj: Obj }>();
  dataRows.forEach((cells, i) => {
    if (isBlankRow(cells)) return;
    const obj = rowToObject<Obj>(columns, headerRow, cells);
    existing.set(joinKey(obj, keyFields), { rowNumber: i + 2, cells, obj });
  });

  const hasVersion = columns.some((c) => c.key === 'version');
  const plan: TablePlan = { updates: [], appends: [], deleteRowNumbers: [], conflicts: [] };

  for (const u of upserts) {
    const key = joinKey(u, keyFields);
    const cur = existing.get(key);

    if (hasVersion) {
      const localVersion = Number(u.version);
      if (cur) {
        const remoteVersion = Number(cur.obj.version);
        const resend = remoteVersion === localVersion && cur.obj.updatedAt === u.updatedAt;
        const versionBehind = remoteVersion !== localVersion - 1;
        // 版数が変わっていなくても、元の行と内容が違えば、外部で編集されたとみなす
        const base = bases?.[key];
        const editedOutside = base ? !sameContent(base, cur.obj) : false;
        if (!resend && (versionBehind || editedOutside)) {
          plan.conflicts.push({ table, key, base: null, local: u, remote: cur.obj });
          continue;
        }
      } else if (localVersion > 1) {
        plan.conflicts.push({ table, key, base: null, local: u, remote: null });
        continue;
      }
    }

    // 知らない列（ユーザーが追加した列）は、保存先の現在の値をそのまま残す
    const values = objectToRow(columns, headerRow, u).map((v, i) =>
      v === undefined ? toWritable(cur?.cells[i]) : v,
    );
    if (cur) plan.updates.push({ rowNumber: cur.rowNumber, values });
    else plan.appends.push(values);
  }

  for (const key of removeKeys) {
    const cur = existing.get(key);
    if (cur) plan.deleteRowNumbers.push(cur.rowNumber);
  }
  plan.deleteRowNumbers.sort((a, b) => b - a);

  return plan;
}
