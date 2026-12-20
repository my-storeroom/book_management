import { toHiragana } from './titleMatch';

const norm = (s: string) => toHiragana(s.normalize('NFKC').toLowerCase());

/** 検索語（空白区切り）がすべて含まれるか。全角半角・大文字小文字・ひらがなとカタカナの違いは無視する */
export function matchesQuery(text: string, query: string): boolean {
  const terms = norm(query).split(/\s+/).filter(Boolean);
  if (terms.length === 0) return true;
  const hay = norm(text);
  return terms.every((t) => hay.includes(t));
}

export const FAQ_LIST_MAX = 10;

/** Q&A：10件以下は一覧、11件以上はカテゴリー分け（15-2） */
export function faqLayout(count: number): 'list' | 'categorized' {
  return count <= FAQ_LIST_MAX ? 'list' : 'categorized';
}
