import type { Snapshot } from '../domain/types';

export const START_PAGE_KEY = 'startPage';

export type StartPage = 'home' | 'works' | 'scan' | 'trash' | 'settings';

export const START_PAGES: Record<StartPage, { label: string; path: string }> = {
  home: { label: 'ホーム', path: '/' },
  works: { label: '作品一覧', path: '/works' },
  scan: { label: 'バーコード登録', path: '/scan' },
  trash: { label: 'ゴミ箱', path: '/trash' },
  settings: { label: '設定', path: '/settings' },
};

/** 設定で決めた初期画面（初期値：ホーム） */
export function readStartPage(snapshot: Snapshot): StartPage {
  const v = snapshot.settings.find((s) => s.key === START_PAGE_KEY)?.value;
  return v && v in START_PAGES ? (v as StartPage) : 'home';
}
