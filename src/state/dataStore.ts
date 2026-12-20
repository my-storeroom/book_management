import { create } from 'zustand';
import { keyOf } from '../domain/schema';
import { expiredRows } from '../domain/trash';
import type { Snapshot, TableName } from '../domain/types';
import { applyChanges, isAlreadyApplied, isEmptyChange, mergePending } from '../storage/changes';
import { ApiError, NetworkError, type SheetFileInfo } from '../storage/google/api';
import { AuthError, clearToken, getAccessToken, preloadGis, tokenRemainingMs } from '../storage/google/auth';
import { GoogleSheetsAdapter } from '../storage/google/GoogleSheetsAdapter';
import { clearRecovery, readCache, readRecovery, writeCache, writeRecovery } from '../storage/localDb';
import { applyResolution, type Choice } from '../storage/resolve';
import type { ChangeSet, Conflict, SaveStatus, TableChange } from '../storage/StorageAdapter';

export type Phase = 'noTarget' | 'needsAuth' | 'loading' | 'ready' | 'error';

/** 前回の未保存の変更（復旧候補） */
export interface RecoveryInfo {
  pending: ChangeSet;
  savedAt: string;
}

const AUTOSAVE_DELAY_MS = 1500;
const TOKEN_REFRESH_MARGIN_MS = 5 * 60 * 1000; // 期限の5分前から、更新を試す
const VERSIONED: readonly TableName[] = ['works', 'books'];

const adapter = new GoogleSheetsAdapter();

const emptySnapshot = (): Snapshot => ({
  works: [], books: [], history: [], historyData: [], settings: [], notified: [],
});

type Row = Record<string, unknown>;

const isOfflineError = (e: unknown): boolean =>
  e instanceof NetworkError || (e instanceof AuthError && e.code === 'network');

interface DataState {
  phase: Phase;
  saveStatus: SaveStatus;
  message: string | null;
  targetId: string | null;
  snapshot: Snapshot;
  revision: string | null;
  pending: ChangeSet;
  conflicts: Conflict[];
  recovery: RecoveryInfo | null;
  conflictDialogOpen: boolean;
  /** 起動時の読み込みの試行が終わったか（初期画面の自動切り替えに使う） */
  bootstrapped: boolean;

  bootstrap(): Promise<void>;
  signIn(): Promise<void>;
  /** 画面を出さずに、再接続を試す（画面に戻ったとき、期限が近いときなど） */
  retryConnect(): Promise<void>;
  createSheet(): Promise<void>;
  listSheets(): Promise<SheetFileInfo[]>;
  chooseSheet(id: string): Promise<void>;
  reload(): Promise<void>;
  discardLocalAndReload(): Promise<void>;
  disconnect(): void;
  edit<K extends TableName>(table: K, rows: Snapshot[K]): void;
  /** 行を完全に削除する（ゴミ箱の完全削除・期限切れの自動削除） */
  remove<K extends TableName>(table: K, rows: Snapshot[K]): void;
  /** ゴミ箱に30日以上ある作品・書籍を、完全に削除する */
  purgeExpired(): void;
  flush(): Promise<void>;
  applyRecovery(): void;
  discardRecovery(): void;
  openConflicts(): void;
  closeConflicts(): void;
  resolveConflict(conflict: Conflict, choice: Choice): void;
  resolveAll(choice: Choice): void;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let flushing = false;
/** 保存中（送信中）の変更。失敗に備えて、復旧用の記録にも含める */
let inflight: ChangeSet = {};

export const useDataStore = create<DataState>()((set, get) => {
  const failureMessage = (e: unknown): string =>
    e instanceof Error && e.message ? e.message : '処理に失敗しました。';

  const scheduleFlush = () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => void get().flush(), AUTOSAVE_DELAY_MS);
  };

  /** 未保存の変更をブラウザ内に退避する（ブラウザを閉じても失われないように） */
  const persist = () => {
    const s = get();
    const id = adapter.getTargetId();
    if (!id || s.recovery) return; // 復旧の確認中は、前回の記録を上書きしない
    void writeRecovery(id, mergePending(inflight, s.pending), s.revision);
  };

  /** 保存先に接続できないとき、前回読み込んだ内容を表示する（2-5） */
  const loadOffline = async (): Promise<boolean> => {
    const targetId = adapter.getTargetId();
    if (!targetId) return false;
    const cached = await readCache(targetId);
    if (!cached) return false;
    const rec = await readRecovery(targetId);
    const pending = rec?.pending ?? {};
    set({
      phase: 'ready', saveStatus: 'offline', targetId, recovery: null, conflicts: [], conflictDialogOpen: false,
      snapshot: applyChanges(cached.snapshot, pending), revision: cached.revision, pending,
      message: '保存先に接続できません。前回読み込んだ内容を表示しています。',
    });
    return true;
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
      const targetId = adapter.getTargetId();
      set({
        phase: 'ready', saveStatus: 'saved', snapshot: r.snapshot, revision: r.revision,
        pending: {}, conflicts: [], targetId, recovery: null, conflictDialogOpen: false,
      });
      if (targetId) {
        void writeCache(targetId, r.snapshot, r.revision);
        // 前回の未保存の変更が残っていれば、反映するか破棄するかを確認する（2-6）
        const rec = await readRecovery(targetId);
        if (rec) {
          if (isEmptyChange(rec.pending) || isAlreadyApplied(r.snapshot, rec.pending)) {
            void clearRecovery(targetId);
          } else {
            set({ recovery: { pending: rec.pending, savedAt: rec.savedAt } });
          }
        }
        get().purgeExpired(); // ゴミ箱に30日以上あるものを完全に削除する
      }
    } catch (e) {
      if (isOfflineError(e)) {
        if (await loadOffline()) return;
        set({ phase: 'error', saveStatus: 'offline', message: failureMessage(e) });
      } else if (e instanceof AuthError) {
        set({ phase: 'needsAuth', message: interactive ? e.message : null });
      } else if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        set({ phase: 'needsAuth', message: '保存先にアクセスできません。再接続してください。' });
      } else {
        set({ phase: 'error', message: failureMessage(e) });
      }
    }
  };

  /** 競合の解決を反映する。すべて解決したら保存を再開する */
  const resolveMany = (targets: Conflict[], choice: Choice) => {
    const s = get();
    const now = new Date().toISOString();
    let next = { snapshot: s.snapshot, pending: s.pending };
    for (const c of targets) next = applyResolution(next, c, choice, now);
    const remaining = s.conflicts.filter((c) => !targets.some((t) => t.table === c.table && t.key === c.key));
    const resolved = remaining.length === 0;
    set({
      snapshot: next.snapshot,
      pending: next.pending,
      conflicts: remaining,
      conflictDialogOpen: !resolved,
      saveStatus: resolved ? (isEmptyChange(next.pending) ? 'saved' : 'dirty') : 'conflict',
      message: resolved ? null : s.message,
    });
    persist();
    if (!resolved) return;
    if (isEmptyChange(next.pending)) void load(false); // 保存先の最新を取り込む
    else scheduleFlush();
  };

  /**
   * 再接続。保存できていない変更が手元にあるときは、読み込み直さずに、接続だけを戻して保存を続ける
   * （読み込み直すと、手元の変更を失うため）。
   */
  const reconnect = async (interactive: boolean): Promise<void> => {
    const s = get();
    if (s.revision !== null && !isEmptyChange(s.pending)) {
      try {
        await getAccessToken(interactive);
        set({ phase: 'ready', message: null, saveStatus: 'dirty' });
        void get().flush();
      } catch (e) {
        if (interactive) set({ message: failureMessage(e) });
      }
      return;
    }
    await load(interactive);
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
    recovery: null,
    conflictDialogOpen: false,
    bootstrapped: false,

    async bootstrap() {
      void preloadGis().catch(() => undefined);
      if (!adapter.isConnected()) {
        set({ phase: 'noTarget', bootstrapped: true });
        return;
      }
      await load(false); // 画面を出さずに接続を試す。できなければ「再接続が必要」
      set({ bootstrapped: true });
    },

    async signIn() {
      await reconnect(true);
    },

    async retryConnect() {
      if (get().phase === 'needsAuth') await reconnect(false);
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
      const id = adapter.getTargetId();
      if (id) await clearRecovery(id);
      inflight = {};
      set({ pending: {}, conflicts: [], conflictDialogOpen: false });
      await load(false);
    },

    disconnect() {
      if (saveTimer) clearTimeout(saveTimer);
      adapter.forget();
      clearToken();
      inflight = {};
      set({
        phase: 'noTarget', saveStatus: 'saved', message: null, targetId: null,
        snapshot: emptySnapshot(), revision: null, pending: {}, conflicts: [], recovery: null,
        conflictDialogOpen: false,
      });
    },

    edit(table, rows) {
      const state = get();
      if (state.recovery) return; // 復旧の確認が終わるまで編集しない
      const now = new Date().toISOString();
      const versioned = VERSIONED.includes(table);

      const snapshotRows = [...(state.snapshot[table] as unknown as Row[])];
      const pendingChange = (state.pending[table] ?? { upserts: [], removeKeys: [] }) as unknown as TableChange<Row>;
      const pendingRows = [...pendingChange.upserts];
      const bases = { ...(pendingChange.bases ?? {}) };

      for (const input of rows as unknown as Row[]) {
        const key = keyOf(table, input);
        const iCur = snapshotRows.findIndex((r) => keyOf(table, r) === key);
        const iPend = pendingRows.findIndex((r) => keyOf(table, r) === key);

        // 最初に編集する時点の行を「元の行」として覚える（外部の編集の検知用）
        if (iPend < 0 && versioned) bases[key] = iCur >= 0 ? snapshotRows[iCur] : null;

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
        pending: { ...state.pending, [table]: { ...pendingChange, upserts: pendingRows, bases } } as ChangeSet,
        saveStatus: state.saveStatus === 'conflict' ? 'conflict' : navigator.onLine ? 'dirty' : 'offline',
        message: null,
      });
      persist();
      scheduleFlush();
    },

    remove(table, rows) {
      const state = get();
      if (state.recovery) return;
      const keys = new Set((rows as unknown as Row[]).map((r) => keyOf(table, r)));
      if (keys.size === 0) return;

      const snapshotRows = (state.snapshot[table] as unknown as Row[]).filter((r) => !keys.has(keyOf(table, r)));
      const change = (state.pending[table] ?? { upserts: [], removeKeys: [] }) as unknown as TableChange<Row>;
      const bases = { ...(change.bases ?? {}) };
      for (const k of keys) delete bases[k];

      set({
        snapshot: { ...state.snapshot, [table]: snapshotRows } as Snapshot,
        pending: {
          ...state.pending,
          [table]: {
            upserts: change.upserts.filter((r) => !keys.has(keyOf(table, r))),
            removeKeys: [...new Set([...change.removeKeys, ...keys])],
            bases,
          },
        } as ChangeSet,
        saveStatus: state.saveStatus === 'conflict' ? 'conflict' : navigator.onLine ? 'dirty' : 'offline',
        message: null,
      });
      persist();
      scheduleFlush();
    },

    purgeExpired() {
      const s = get();
      if (s.phase !== 'ready' || s.recovery || s.saveStatus === 'conflict') return;
      const { works, books } = expiredRows(s.snapshot, new Date());
      if (books.length > 0) get().remove('books', books as Snapshot['books']);
      if (works.length > 0) get().remove('works', works as Snapshot['works']);
    },

    async flush() {
      if (saveTimer) clearTimeout(saveTimer);
      const s = get();
      if (s.phase !== 'ready' || s.saveStatus === 'conflict' || s.recovery) return;
      if (isEmptyChange(s.pending)) {
        if (s.saveStatus !== 'offline') set({ saveStatus: 'saved' });
        return;
      }
      if (!navigator.onLine) {
        set({ saveStatus: 'offline' });
        return;
      }
      if (flushing) return;

      flushing = true;
      const batch = s.pending;
      inflight = batch;
      set({ pending: {}, saveStatus: 'saving', message: null });
      let result;
      try {
        result = await adapter.save(batch, s.revision ?? '');
      } finally {
        flushing = false;
        inflight = {};
      }

      if (result.ok) {
        const nothingLeft = isEmptyChange(get().pending);
        set({ revision: result.revision, saveStatus: nothingLeft ? 'saved' : 'dirty', message: null });
        persist();
        const id = adapter.getTargetId();
        if (id) void writeCache(id, get().snapshot, result.revision);
        if (!nothingLeft) scheduleFlush();
        else if (result.remoteChanged) await load(false); // 他の端末の変更を取り込む
        return;
      }

      // 失敗：送れなかった変更を戻す（保存中に増えた変更とは重ねる）
      const restored = mergePending(batch, get().pending);
      if (result.reason === 'conflict') {
        set({ pending: restored, conflicts: result.conflicts, saveStatus: 'conflict', conflictDialogOpen: true,
          message: '他の端末で先に変更されたデータがあります。' });
      } else if (result.reason === 'offline') {
        set({ pending: restored, saveStatus: 'offline', message: result.message ?? null });
      } else if (result.reason === 'auth') {
        set({ pending: restored, saveStatus: 'error', phase: 'needsAuth', message: result.message ?? null });
      } else {
        set({ pending: restored, saveStatus: 'error', message: result.message ?? '保存に失敗しました。' });
      }
      persist();
    },

    applyRecovery() {
      const s = get();
      const rec = s.recovery;
      if (!rec) return;
      set({
        snapshot: applyChanges(s.snapshot, rec.pending),
        pending: mergePending(rec.pending, s.pending),
        recovery: null,
        saveStatus: 'dirty',
        message: null,
      });
      persist();
      scheduleFlush();
    },

    discardRecovery() {
      const id = adapter.getTargetId();
      if (id) void clearRecovery(id);
      set({ recovery: null });
    },

    openConflicts() {
      if (get().conflicts.length > 0) set({ conflictDialogOpen: true });
    },

    closeConflicts() {
      set({ conflictDialogOpen: false });
    },

    resolveConflict(conflict, choice) {
      resolveMany([conflict], choice);
    },

    resolveAll(choice) {
      resolveMany(get().conflicts, choice);
    },
  };
});

/** 画面を離れるときの警告、通信の復旧・切断への対応 */
export function initDataGuards(): void {
  window.addEventListener('beforeunload', (e) => {
    const s = useDataStore.getState();
    if (!isEmptyChange(s.pending) || s.saveStatus === 'saving') {
      e.preventDefault();
      e.returnValue = '';
    }
  });
  window.addEventListener('online', () => {
    const s = useDataStore.getState();
    if (s.phase !== 'ready') return;
    if (s.saveStatus !== 'offline' && s.saveStatus !== 'error') return;
    // 変更があれば保存、なければ保存先の最新を読み込み直す
    if (!isEmptyChange(s.pending)) void s.flush();
    else void s.reload();
  });
  // 画面に戻ったとき、接続が切れていれば、画面を出さずに再接続を試す
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void useDataStore.getState().retryConnect();
  });
  // トークンの期限が近づいたら、使っている間に、画面を出さずに更新を試す
  window.setInterval(() => {
    const left = tokenRemainingMs();
    if (left !== null && left < TOKEN_REFRESH_MARGIN_MS && useDataStore.getState().phase === 'ready') {
      void getAccessToken(false).catch(() => undefined);
    }
  }, 60_000);
  window.addEventListener('offline', () => {
    const s = useDataStore.getState();
    if (s.phase === 'ready') useDataStore.setState({ saveStatus: 'offline' });
  });
}
