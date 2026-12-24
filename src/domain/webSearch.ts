import type { Book, Work } from './types';

/** 新刊の発売日をWebで調べるときの、検索語の初期値：「作品タイトル 新刊発売日」 */
export function defaultQuery(work: Pick<Work, 'title'>): string {
  return `${work.title} 新刊発売日`;
}

/** 登録済みの最大の巻数の、次の巻（整数の巻数があるときだけ）。例：5巻まで登録済み → 「6巻」 */
export function nextVolumeLabel(books: readonly Pick<Book, 'volumeNumber' | 'deletedAt'>[]): string | null {
  const vols = books.filter((b) => !b.deletedAt && b.volumeNumber !== null).map((b) => b.volumeNumber as number);
  if (vols.length === 0) return null;
  return `${Math.floor(Math.max(...vols)) + 1}巻`;
}

/** 検索語に、語を足す（すでに含まれていれば、足さない） */
export function appendTerm(query: string, term: string): string {
  const q = query.trim();
  const t = term.trim();
  if (!t || q.includes(t)) return q;
  return q ? `${q} ${t}` : t;
}

export function searchUrl(query: string): string {
  return `https://www.google.com/search?q=${encodeURIComponent(query.trim())}`;
}
