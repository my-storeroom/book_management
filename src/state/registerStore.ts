import { create } from 'zustand';
import { ISBN_ERROR_MESSAGES, normalizeIsbn } from '../domain/isbn';
import {
  buildRegistration, describeTarget, differences, findExistingByIsbn,
  type DraftItem, type DupDecision,
} from '../domain/registration';
import { compactVolumeLabel, halfWidthDigits, resolveTitle } from '../domain/titleMatch';
import { lookupIsbn, type LookupResult } from '../services/isbnLookup';
import { useDataStore } from './dataStore';

export interface ItemState extends DraftItem {
  status: 'loading' | 'done' | 'notfound' | 'error';
  tried: LookupResult['tried'];
}

export type AddResult = 'added' | 'duplicate' | 'empty' | 'invalid' | 'not-book';

interface RegisterState {
  items: ItemState[];
  registering: boolean;
  result: string | null;

  addIsbn(raw: string): AddResult;
  addBlank(): void;
  update(id: string, patch: Partial<DraftItem>): void;
  remove(id: string): void;
  clear(): void;
  startRegister(): void;
  cancelRegister(): void;
  setDecision(id: string, decision: DupDecision): void;
  commit(): void;
  dismissResult(): void;
}

export const CONFIRM_OWNERSHIP_KEY = 'confirmOwnershipChange';

/** 登録設定：重複購入時に所有状態を変更する前に確認するか（初期値：確認する） */
export function readConfirmOwnership(): boolean {
  return useDataStore.getState().snapshot.settings.find((s) => s.key === CONFIRM_OWNERSHIP_KEY)?.value !== 'OFF';
}

const newDraft = (over: Partial<ItemState>): ItemState => ({
  id: crypto.randomUUID(), isbn: null, title: '', volumeLabel: null, releaseDate: null, ownState: '所有',
  note: null, author: null, publisher: null, coverUrl: null, titleKana: null,
  workChoice: { mode: 'auto' }, status: 'done', tried: [], ...over,
});

export const useRegisterStore = create<RegisterState>()((set, get) => ({
  items: [],
  registering: false,
  result: null,

  addIsbn(raw) {
    const n = normalizeIsbn(raw);
    if (!n.ok) return n.reason;
    const isbn = n.isbn13;
    if (get().items.some((i) => i.isbn === isbn)) return 'duplicate';

    const item = newDraft({ isbn, title: `ISBN ${isbn}`, status: 'loading' });
    set((s) => ({ items: [...s.items, item], result: null }));

    void lookupIsbn(isbn).then(({ info, tried }) => {
      set((s) => ({
        items: s.items.map((i) => {
          if (i.id !== item.id) return i;
          if (!info) {
            const allFailed = tried.every((t) => !t.ok);
            return { ...i, tried, status: allFailed ? 'error' : 'notfound' };
          }
          const works = useDataStore.getState().snapshot.works.filter((w) => !w.deletedAt && !w.mergedInto);
          const r = resolveTitle(info.title, works, info.volume);
          return {
            ...i, tried, status: 'done', title: info.title,
            volumeLabel: r.volumeLabel ? compactVolumeLabel(halfWidthDigits(r.volumeLabel)) : null,
            releaseDate: info.releaseDate, author: info.author, publisher: info.publisher,
            coverUrl: info.coverUrl, titleKana: info.titleKana,
          };
        }),
      }));
    });
    return 'added';
  },

  addBlank() {
    set((s) => ({ items: [...s.items, newDraft({ ownState: '所有' })], result: null }));
  },

  update(id, patch) {
    set((s) => ({ items: s.items.map((i) => (i.id === id ? { ...i, ...patch, dupDecision: undefined } : i)) }));
  },

  remove(id) {
    set((s) => ({ items: s.items.filter((i) => i.id !== id) }));
  },

  clear() {
    set({ items: [], registering: false });
  },

  startRegister() {
    const snapshot = useDataStore.getState().snapshot;
    const confirmOwnership = readConfirmOwnership();
    // 登録済みで未所有の本：設定がOFFで、情報の違いもなければ、確認せずに所有へ変更する（4-6）
    set((s) => ({
      registering: true,
      items: s.items.map((i) => {
        const existing = findExistingByIsbn(snapshot, i.isbn);
        if (!existing || i.dupDecision) return i;
        if (existing.ownState !== '所有' && !confirmOwnership && differences(existing, i).length === 0) {
          return { ...i, dupDecision: { action: 'setOwned', updateFields: [] } };
        }
        return i;
      }),
    }));
  },

  cancelRegister() {
    set({ registering: false });
  },

  setDecision(id, decision) {
    set((s) => ({ items: s.items.map((i) => (i.id === id ? { ...i, dupDecision: decision } : i)) }));
  },

  commit() {
    const { items } = get();
    const data = useDataStore.getState();
    const plan = buildRegistration(items, data.snapshot, new Date().toISOString(), () => crypto.randomUUID());

    if (plan.newWorks.length) data.edit('works', plan.newWorks);
    const books = [...plan.newBooks, ...plan.updatedBooks];
    if (books.length) data.edit('books', books);

    const parts = [`${plan.newBooks.length}冊を登録しました`];
    if (plan.newWorks.length) parts.push(`新規作品 ${plan.newWorks.length}件`);
    if (plan.updatedBooks.length) parts.push(`既存の本の更新 ${plan.updatedBooks.length}冊`);
    if (plan.skipped) parts.push(`登録なし ${plan.skipped}冊`);
    set({ items: [], registering: false, result: parts.join('、') });
  },

  dismissResult() {
    set({ result: null });
  },
}));

export { ISBN_ERROR_MESSAGES, describeTarget };
