import type { Cell } from '../../domain/rowMapper';
import { AuthError, clearToken, getAccessToken } from './auth';

const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';
const DRIVE = 'https://www.googleapis.com/drive/v3/files';

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export class NetworkError extends Error {
  constructor() {
    super('通信できませんでした。接続を確認してください。');
  }
}

async function request<T>(url: string, init: RequestInit = {}): Promise<T> {
  const token = await getAccessToken(false);
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: {
        ...(init.headers ?? {}),
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
    });
  } catch {
    throw new NetworkError();
  }
  if (!res.ok) {
    let message = '';
    try {
      const body = (await res.json()) as { error?: { message?: string } };
      message = body.error?.message ?? '';
    } catch {
      /* 本文なし */
    }
    if (res.status === 401) clearToken();
    throw new ApiError(res.status, message);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

export { AuthError };

// ---- Drive ----

export async function getRevision(spreadsheetId: string): Promise<string> {
  const f = await request<{ version?: string; modifiedTime?: string }>(
    `${DRIVE}/${spreadsheetId}?fields=version,modifiedTime`,
  );
  return `${f.version ?? ''}:${f.modifiedTime ?? ''}`;
}

export interface SheetFileInfo {
  id: string;
  name: string;
  modifiedTime: string;
}

export async function findSpreadsheets(name: string): Promise<SheetFileInfo[]> {
  const q = `name='${name.replace(/'/g, "\\'")}' and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false`;
  const res = await request<{ files?: SheetFileInfo[] }>(
    `${DRIVE}?q=${encodeURIComponent(q)}&fields=files(id,name,modifiedTime)&orderBy=modifiedTime%20desc&pageSize=20`,
  );
  return res.files ?? [];
}

// ---- Sheets ----

export interface SheetProps {
  sheetId: number;
  title: string;
  /** シートの行数（用意されている行の数） */
  rowCount: number;
}

export async function createSpreadsheet(title: string, sheetTitles: string[]): Promise<string> {
  const res = await request<{ spreadsheetId: string }>(SHEETS, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title, locale: 'ja_JP' },
      sheets: sheetTitles.map((t) => ({
        properties: { title: t, gridProperties: { frozenRowCount: 1 } },
      })),
    }),
  });
  return res.spreadsheetId;
}

export async function getSheetProps(spreadsheetId: string): Promise<SheetProps[]> {
  const res = await request<{ sheets: { properties: { sheetId: number; title: string; gridProperties?: { rowCount?: number } } }[] }>(
    `${SHEETS}/${spreadsheetId}?fields=sheets.properties(sheetId,title,gridProperties(rowCount))`,
  );
  return res.sheets.map((s) => ({
    sheetId: s.properties.sheetId,
    title: s.properties.title,
    rowCount: s.properties.gridProperties?.rowCount ?? 1000,
  }));
}

export async function addSheets(spreadsheetId: string, titles: string[]): Promise<void> {
  await request(`${SHEETS}/${spreadsheetId}:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      requests: titles.map((title) => ({
        addSheet: { properties: { title, gridProperties: { frozenRowCount: 1 } } },
      })),
    }),
  });
}

export async function batchGetValues(spreadsheetId: string, ranges: string[]): Promise<Cell[][][]> {
  const qs = ranges.map((r) => `ranges=${encodeURIComponent(r)}`).join('&');
  const res = await request<{ valueRanges: { values?: Cell[][] }[] }>(
    `${SHEETS}/${spreadsheetId}/values:batchGet?${qs}&valueRenderOption=FORMATTED_VALUE&majorDimension=ROWS`,
  );
  return res.valueRanges.map((v) => v.values ?? []);
}

export interface RangeValues {
  range: string;
  values: (string | number)[][];
}

export async function batchUpdateValues(spreadsheetId: string, data: RangeValues[]): Promise<void> {
  await request(`${SHEETS}/${spreadsheetId}/values:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({ valueInputOption: 'RAW', data }),
  });
}

export async function appendValues(
  spreadsheetId: string,
  range: string,
  values: (string | number)[][],
): Promise<void> {
  await request(
    `${SHEETS}/${spreadsheetId}/values/${encodeURIComponent(range)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    { method: 'POST', body: JSON.stringify({ values }) },
  );
}

/** シートの行を、末尾に増やす（行数が足りなくなったとき） */
export async function addRows(spreadsheetId: string, sheetId: number, length: number): Promise<void> {
  await request(`${SHEETS}/${spreadsheetId}:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({ requests: [{ appendDimension: { sheetId, dimension: 'ROWS', length } }] }),
  });
}

export interface DeleteRowsRequest {
  deleteDimension: {
    range: { sheetId: number; dimension: 'ROWS'; startIndex: number; endIndex: number };
  };
}

export async function deleteRows(spreadsheetId: string, requests: DeleteRowsRequest[]): Promise<void> {
  await request(`${SHEETS}/${spreadsheetId}:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({ requests }),
  });
}
