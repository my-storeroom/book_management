import { create } from 'zustand';
import { keyOf } from '../domain/schema';
import type { Snapshot, TableName } from '../domain/types';
import type { ChangeSet, Conflict, SaveStatus, TableChange } from '../storage/StorageAdapter';
import { ApiError, NetworkError } from '../storage/google/api';
import { AuthError, preloadGis } from '../storage/google/auth';
import { GoogleSheetsAdapter } from '../storage/google/GoogleSheetsAdapter';
import type { SheetFileInfo } from '../storage/google/api';

export type Phase = 'noTarget' | 'needsAuth' | 'loading' | 'ready' | 'error';

const AUTOSAVE_DELAY_MS = 1500;
const VERSIONED: readonly TableName[] = ['works', 'books'];

const adapter = new GoogleSheetsAdapter();

const emptySnapshot = (): Snapshot => ({
  works: [], books: [], history: [], historyData: [], settings: [], notified: [],
});

type Row = Record<string, unknown>;

function isEmptyChange(c: ChangeSet): boolean {
  return Object.values(c).every((t) => !t || (t.upserts.length === 0 && t.removeKeys.length === 0));
}

/** older に newer を重ねる（同じ行は newer が勝つ） */
function mergePending(older: ChangeSet, newer: ChangeSet): ChangeSet {
  const out: Record<string, TableChange<unknown>> = {};
  const tables = new Set([...Object.keys(older), ...Object.keys(newer)]) as Set<TableName>;
  for (const t of tables) {
    const a = (older[t] ?? { upserts: [], removeKeys: [] }) as unknown as TableChange<Row>;
    const b = (newer[t] ?? { upserts: [], removeKeys: [] }) as unknown as TableChange<Row>;
    const map = new Map<string, Row>();
    for (const r of a.upserts) map.set(keyOf(t, r), r);
    for (const r of b.upserts) map.set(keyOf(t, r), r);
    out[t] = { upserts: [...map.values()], removeKeys: [...new Set([...a.removeKeys, ...b.removeKeys])] };
  }
  return out as ChangeSet;
}

interface DataState {
  phase: Phase;
  saveStatus: SaveStatus;
  message: string | null;
  targetId: string | null;
  snapshot: Snapshot;
  revision: string | null;
  pending: ChangeSet;
  conflicts: Conflict[];

  bootstrap(): Promise<void>;
  signIn(): Promise<void>;
  createSheet(): Promise<void>;
  listSheets(): Promise<SheetFileInfo[]>;
  chooseSheet(id: string): Promise<void>;
  reload(): Promise<void>;
  discardLocalAndReload(): Promise<void>;
  disconnect(): void;
  edit<K extends TableName>(table: K, rows: Snapshot[K]): void;
  flush(): Promise<void>;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let flushing = false;

export const useDataStore = create<DataState>()((set, get) => {
  const failureMessage = (e: unknown): string => {
    if (e instanceof AuthError || e instanceof NetworkError || e instanceof ApiError || e instanceof Error) {
      return e.message || '処理に失敗しました。';
    }
    return '処理に失敗しました。';
  };

  const scheduleFlush = () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => void get().flush(), AUTOSAVE_DELAY_MS);
  };

  const load = async (interactive: boolean): Promise<void> => {
    set({ phase: 'loading', message: null });
    try {
      if (interactive) await adapter.connect();
      if (!adapter.isConnected()) {
        set({ phase: 'noTarget', targetId: null });
        return;
      }
      const r = await adapter.load();
      set({
        phase: 'ready', saveStatus: 'saved', snapshot: r.snapshot, revision: r.revision,
        pending: {}, conflicts: [], targetId: adapter.getTargetId(),
      });
    } catch (e) {
      if (e instanceof AuthError) {
        set({ phase: 'needsAuth', message: interactive ? e.message : null });
      } else if (e instanceof NetworkError) {
        set({ phase: 'error', saveStatus: 'offline', message: e.message });
      } else if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        set({ phase: 'needsAuth', message: '保存先にアクセスできません。再接続してください。' });
      } else {
        set({ phase: 'error', message: failureMessage(e) });
      }
    }
  };

  return {
    phase: adapter.isConnected() ? 'needsAuth' : 'noTarget',
    saveStatus: 'saved',
    message: null,
    targetId: adapter.getTargetId(),
    snapshot: emptySnapshot(),
    revision: null,
    pending: {},
    conflicts: [],

    async bootstrap() {
      void preloadGis().catch(() => undefined);
      if (!adapter.isConnected()) {
        set({ phase: 'noTarget' });
        return;
      }
      await load(false); // 画面を出さずに接続を試す。できなければ「再接続が必要」
    },

    async signIn() {
      await load(true);
    },

    async createSheet() {
      set({ phase: 'loading', message: null });
      try {
        await adapter.connect();
        await adapter.createSpreadsheet();
      } catch (e) {
        set({ phase: adapter.isConnected() ? 'needsAuth' : 'noTarget', message: failureMessage(e) });
        return;
      }
      await load(false);
    },

    async listSheets() {
      await adapter.connect();
      return adapter.findSpreadsheets();
    },

    async chooseSheet(id) {
      adapter.useSpreadsheet(id);
      await load(false);
    },

    async reload() {
      if (!isEmptyChange(get().pending)) {
        set({ message: '未保存の変更があるため、読み込み直せません。先に保存してください。' });
        return;
      }
      await load(false);
    },

    async discardLocalAndReload() {
      if (saveTimer) clearTimeout(saveTimer);
      set({ pending: {}, conflicts: [] });
      await load(false);
    },

    disconnect() {
      if (saveTimer) clearTimeout(saveTimer);
      adapter.forget();
      set({
        phase: 'noTarget', saveStatus: 'saved', message: null, targetId: null,
        snapshot: emptySnapshot(), revision: null, pending: {}, conflicts: [],
      });
    },

    edit(table, rows) {
      const state = get();
      const now = new Date().toISOString();
      const versioned = VERSIONED.includes(table);

      const snapshotRows = [...(state.snapshot[table] as unknown as Row[])];
      const pendingChange = (state.pending[table] ?? { upserts: [], removeKeys: [] }) as unknown as TableChange<Row>;
      const pendingRows = [...pendingChange.upserts];

      for (const input of rows as unknown as Row[]) {
        const key = keyOf(table, input);
        const iCur = snapshotRows.findIndex((r) => keyOf(table, r) === key);
        const iPend = pendingRows.findIndex((r) => keyOf(table, r) === key);

        let next: Row = input;
        if (versioned) {
          // 版数は「保存済みの版 + 1」。保存前に同じ行を何度編集しても +1 のまま。
          const version =
            iPend >= 0 ? Number(pendingRows[iPend].version)
            : iCur >= 0 ? Number(snapshotRows[iCur].version) + 1
            : 1;
          next = { ...input, version, updatedAt: now };
        }
        if (iCur >= 0) snapshotRows[iCur] = next; else snapshotRows.push(next);
        if (iPend >= 0) pendingRows[iPend] = next; else pendingRows.push(next);
      }

      set({
        snapshot: { ...state.snapshot, [table]: snapshotRows } as Snapshot,
        pending: { ...state.pending, [table]: { ...pendingChange, upserts: pendingRows } } as ChangeSet,
        saveStatus: 'dirty',
        message: null,
      });
      scheduleFlush();
    },

    async flush() {
      if (saveTimer) clearTimeout(saveTimer);
      const s = get();
      if (s.phase !== 'ready' || s.saveStatus === 'conflict') return;
      if (isEmptyChange(s.pending)) {
        set({ saveStatus: 'saved' });
        return;
      }
      if (flushing) return;

      flushing = true;
      const batch = s.pending;
      set({ pending: {}, saveStatus: 'saving', message: null });
      let result;
      try {
        result = await adapter.save(batch, s.revision ?? '');
      } finally {
        flushing = false;
      }

      if (result.ok) {
        const rest = isEmptyChange(get().pending);
        set({ revision: result.revision, saveStatus: rest ? 'saved' : 'dirty' });
        if (!rest) scheduleFlush();
        else if (result.remoteChanged) await load(false); // 他の端末の変更を取り込む
        return;
      }

      // 失敗：送れなかった変更を戻す（保存中に増えた変更とは重ねる）
      const restored = mergePending(batch, get().pending);
      if (result.reason === 'conflict') {
        set({ pending: restored, conflicts: result.conflicts, saveStatus: 'conflict',
          message: '他の端末で先に変更されたデータがあります。' });
      } else if (result.reason === 'offline') {
        set({ pending: restored, saveStatus: 'offline', message: result.message ?? null });
      } else if (result.reason === 'auth') {
        set({ pending: restored, saveStatus: 'error', phase: 'needsAuth', message: result.message ?? null });
      } else {
        set({ pending: restored, saveStatus: 'error', message: result.message ?? '保存に失敗しました。' });
      }
    },
  };
});

/** 画面を離れるときの警告、通信復旧時の再保存 */
export function initDataGuards(): void {
  window.addEventListener('beforeunload', (e) => {
    const s = useDataStore.getState();
    const unsaved = !isEmptyChange(s.pending) || s.saveStatus === 'saving';
    if (unsaved) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
  window.addEventListener('online', () => {
    const s = useDataStore.getState();
    if (s.saveStatus === 'offline' || s.saveStatus === 'error') void s.flush();
  });
  window.addEventListener('offline', () => {
    const s = useDataStore.getState();
    if (s.phase === 'ready' && !isEmptyChange(s.pending)) useDataStore.setState({ saveStatus: 'offline' });
  });
}
