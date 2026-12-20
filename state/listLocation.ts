/** 作品一覧の条件（検索・並び替え・絞り込み・ページ）を覚えておき、詳細から戻るときに使う */
const KEY = 'bm.listSearch';

export function saveListSearch(search: string): void {
  try { sessionStorage.setItem(KEY, search); } catch { /* 無視 */ }
}

export function loadListSearch(): string {
  try { return sessionStorage.getItem(KEY) ?? ''; } catch { return ''; }
}
