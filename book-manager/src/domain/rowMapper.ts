// シートの1行 ⇔ オブジェクト変換。
// 列は位置ではなくヘッダー名で参照するので、手作業で列を並べ替えても壊れない。

export type CellKind = 'text' | 'int' | 'decimal';
export type Cell = string | number | boolean | null | undefined;

export interface ColumnDef<T> {
  key: Extract<keyof T, string>;
  header: string;
  kind: CellKind;
  required?: boolean;
}

export function rowToObject<T>(
  columns: readonly ColumnDef<T>[],
  headerRow: readonly string[],
  row: readonly Cell[],
): T {
  const index = new Map<string, number>();
  headerRow.forEach((h, i) => index.set(h, i));

  const out: Record<string, unknown> = {};
  for (const col of columns) {
    const i = index.get(col.header);
    const raw = i === undefined ? undefined : row[i];
    const text = raw === null || raw === undefined ? '' : String(raw);

    if (col.kind === 'text') {
      out[col.key] = text === '' ? (col.required ? '' : null) : text;
      continue;
    }
    const n = col.kind === 'int' ? Number.parseInt(text, 10) : Number.parseFloat(text);
    out[col.key] = Number.isFinite(n) ? n : col.required ? 0 : null;
  }
  return out as T;
}

/**
 * オブジェクトをヘッダー順の配列にする。
 * このアプリが知らない列（ユーザーが追加した列）は undefined を返す。
 * 保存側はその位置を書き換えない（上書きして消さない）こと。
 */
export function objectToRow<T>(
  columns: readonly ColumnDef<T>[],
  headerRow: readonly string[],
  obj: T,
): (string | number | undefined)[] {
  const byHeader = new Map(columns.map((c) => [c.header, c]));
  const record = obj as Record<string, unknown>;

  return headerRow.map((h) => {
    const col = byHeader.get(h);
    if (!col) return undefined;
    const v = record[col.key];
    if (v === null || v === undefined) return '';
    return typeof v === 'number' ? v : String(v);
  });
}

/** 不足しているヘッダーを末尾に足したヘッダー行を返す。 */
export function ensureHeaders<T>(
  columns: readonly ColumnDef<T>[],
  headerRow: readonly string[],
): { headerRow: string[]; added: string[] } {
  const next = [...headerRow];
  const added: string[] = [];
  for (const col of columns) {
    if (!next.includes(col.header)) {
      next.push(col.header);
      added.push(col.header);
    }
  }
  return { headerRow: next, added };
}
