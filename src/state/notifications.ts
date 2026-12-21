import { create } from 'zustand';
import { toDateString } from '../domain/date';
import { describeDue, dueNotifications, staleNotified } from '../domain/notifications';
import { useDataStore } from './dataStore';

/** アプリ内通知（ブラウザ通知が使えないとき） */
export interface NoticeGroup {
  title: string;
  lines: string[];
}

interface InAppState {
  groups: NoticeGroup[];
  push(title: string, lines: string[]): void;
  clear(): void;
}

export const useInAppNotify = create<InAppState>()((set) => ({
  groups: [],
  push: (title, lines) => set((s) => ({ groups: [...s.groups.filter((g) => g.title !== title), { title, lines }] })),
  clear: () => set({ groups: [] }),
}));

export const NOTIFY_KEY = 'notifyEnabled';

/** 発売予定の通知のON／OFF（初期値：ON） */
export function notifyEnabled(): boolean {
  return useDataStore.getState().snapshot.settings.find((s) => s.key === NOTIFY_KEY)?.value !== 'OFF';
}

export type PermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

export function browserPermission(): PermissionState {
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
}

async function showBrowserNotification(title: string, body: string): Promise<boolean> {
  if (browserPermission() !== 'granted') return false;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) {
      await reg.showNotification(title, { body, tag: 'release' }); // Androidでは、この方法だけが使える
      return true;
    }
    new Notification(title, { body });
    return true;
  } catch {
    return false;
  }
}

/** お知らせを出す。ブラウザ通知が使えればそれを使い、使えなければアプリ内の通知にする */
export async function deliverNotice(title: string, lines: string[]): Promise<void> {
  const delivered = await showBrowserNotification(title, lines.join('\n'));
  if (!delivered) useInAppNotify.getState().push(title, lines);
}

/** 通知が届くかを試す（設定画面のテスト用） */
export async function sendTestNotification(): Promise<boolean> {
  return showBrowserNotification('本管理：テスト通知', 'この通知が見えれば、ブラウザの通知は使えます。');
}

let lastRun: string | null = null;

/**
 * アプリを開いたときに、通知する発売予定を判定する（1日1回、保存先ごと）。
 * ブラウザ通知が使えれば、それを使い、使えなければアプリ内通知にする。
 */
export async function runNotifications(): Promise<void> {
  const s = useDataStore.getState();
  if (s.phase !== 'ready' || s.recovery || s.saveStatus === 'conflict') return;
  const today = toDateString(new Date());
  const runKey = `${s.targetId}|${today}`;
  if (lastRun === runKey) return;
  lastRun = runKey;

  const stale = staleNotified(s.snapshot.notified, today);
  if (stale.length) s.remove('notified', stale);
  if (!notifyEnabled()) return;

  const due = dueNotifications(s.snapshot, today, s.snapshot.notified);
  if (due.length === 0) return;

  const lines = due.map(describeDue);
  await deliverNotice('発売予定のお知らせ', lines);

  const now = new Date().toISOString();
  useDataStore.getState().edit(
    'notified',
    due.map((d) => ({ bookId: d.target.key, kind: d.kind, targetDate: d.target.date, notifiedAt: now })),
  );
}
