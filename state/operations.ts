import type { OperationPlan } from '../domain/operations';
import type { Book, HistoryDataRow, HistoryEntry, Work } from '../domain/types';
import { useDataStore } from './dataStore';

/** 取り消せる操作の件数（直近20件） */
export const HISTORY_LIMIT = 20;

function ensureEditable(): void {
  const s = useDataStore.getState();
  if (s.phase !== 'ready') throw new Error('保存先に接続してから操作してください。');
  if (s.recovery) throw new Error('先に、未保存の変更の復旧の確認を済ませてください。');
}

/** 操作の計画を反映し、履歴（取り消し用の、操作前の行）を残す。操作IDを返す */
export function commitOperation(plan: OperationPlan): string {
  ensureEditable();
  const store = useDataStore.getState();
  const id = crypto.randomUUID();

  if (plan.works.length) store.edit('works', plan.works);
  if (plan.books.length) store.edit('books', plan.books);

  const entry: HistoryEntry = { id, kind: plan.kind, executedAt: new Date().toISOString(), summary: plan.summary, undoneAt: null };
  const rows: HistoryDataRow[] = [
    ...plan.before.works.map((w) => ({ operationId: id, sheet: '作品' as const, targetId: w.id, before: JSON.stringify(w) })),
    ...plan.createdWorkIds.map((wid) => ({ operationId: id, sheet: '作品' as const, targetId: wid, before: null })),
    ...plan.before.books.map((b) => ({ operationId: id, sheet: '書籍' as const, targetId: b.id, before: JSON.stringify(b) })),
  ];
  store.edit('history', [entry]);
  store.edit('historyData', rows);

  trimHistory();
  return id;
}

/**
 * 履歴が20件を超えたら、古いものから消す。取り消せなくなる時点で、
 * 統合で隠れていた作品（統合元）も、完全に削除する。
 */
export function trimHistory(): void {
  const store = useDataStore.getState();
  const { history, historyData, works } = store.snapshot;
  const excess = [...history].sort((a, b) => b.executedAt.localeCompare(a.executedAt)).slice(HISTORY_LIMIT);
  for (const op of excess) {
    const rows = historyData.filter((r) => r.operationId === op.id);
    const hiddenSources = rows
      .filter((r) => r.sheet === '作品' && r.before !== null)
      .map((r) => works.find((w) => w.id === r.targetId))
      .filter((w): w is Work => Boolean(w && w.mergedInto));
    if (hiddenSources.length) store.remove('works', hiddenSources);
    if (rows.length) store.remove('historyData', rows);
    store.remove('history', [op]);
  }
}

export type UndoResult = { ok: true } | { ok: false; message: string };

/** 操作を取り消す：操作前の行に戻し、新規作成された作品は削除する */
export function undoOperation(opId: string): UndoResult {
  try {
    ensureEditable();
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : '取り消せません。' };
  }
  const store = useDataStore.getState();
  const { history, historyData } = store.snapshot;
  const op = history.find((h) => h.id === opId);
  if (!op) return { ok: false, message: '操作が見つかりません。' };
  if (op.undoneAt) return { ok: false, message: 'この操作は、すでに取り消しています。' };

  const rows = historyData.filter((r) => r.operationId === opId);
  const touched = new Set(rows.map((r) => `${r.sheet}:${r.targetId}`));
  const blocked = history.some(
    (h) => h.id !== opId && !h.undoneAt && h.executedAt > op.executedAt &&
      historyData.some((r) => r.operationId === h.id && touched.has(`${r.sheet}:${r.targetId}`)),
  );
  if (blocked) {
    return { ok: false, message: 'このあとに、同じ作品・書籍への別の操作があります。新しい操作から順に取り消してください。' };
  }

  const worksBack: Work[] = [];
  const booksBack: Book[] = [];
  const worksRemove: Work[] = [];
  for (const r of rows) {
    if (r.sheet === '作品') {
      if (r.before) worksBack.push(JSON.parse(r.before) as Work);
      else {
        const w = store.snapshot.works.find((x) => x.id === r.targetId);
        if (w) worksRemove.push(w);
      }
    } else if (r.before) {
      booksBack.push(JSON.parse(r.before) as Book);
    }
  }

  if (booksBack.length) store.edit('books', booksBack);
  if (worksBack.length) store.edit('works', worksBack);
  if (worksRemove.length) store.remove('works', worksRemove); // 書籍を戻したあとで、新規作成した作品を消す
  store.edit('history', [{ ...op, undoneAt: new Date().toISOString() }]);
  return { ok: true };
}
