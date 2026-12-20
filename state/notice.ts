import { create } from 'zustand';

/** 画面上部に出す短い通知。取り消せる操作には、取り消し用の操作IDが付く */
interface NoticeState {
  message: string | null;
  undoId: string | null;
  /** メッセージに添える、画面へのリンク */
  link: { to: string; label: string } | null;
  show(message: string, undoId?: string, link?: { to: string; label: string }): void;
  clear(): void;
}

export const useNoticeStore = create<NoticeState>()((set) => ({
  message: null,
  undoId: null,
  link: null,
  show: (message, undoId, link) => set({ message, undoId: undoId ?? null, link: link ?? null }),
  clear: () => set({ message: null, undoId: null, link: null }),
}));
