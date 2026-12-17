import type { RawSeriesItem } from '../domain/series';

export class SeriesSearchError extends Error {
  readonly code: 'rate' | 'network' | 'parse';
  constructor(code: 'rate' | 'network' | 'parse', message: string) {
    super(message);
    this.code = code;
  }
}

const TIMEOUT_MS = 15000;
export const NDL_PAGE_SIZE = 200;

/** 国立国会図書館サーチ（OpenSearch）で、タイトルから図書を探す */
export async function fetchSeriesFromNdl(title: string): Promise<{ items: RawSeriesItem[]; truncated: boolean }> {
  const url = `https://ndlsearch.ndl.go.jp/api/opensearch?title=${encodeURIComponent(title)}&mediatype=1&cnt=${NDL_PAGE_SIZE}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);

  let text: string;
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (res.status === 429) {
      throw new SeriesSearchError('rate', 'アクセスが集中しています。しばらく待ってから、もう一度お試しください。');
    }
    if (!res.ok) throw new SeriesSearchError('network', `刊行情報を取得できませんでした（HTTP ${res.status}）。`);
    text = await res.text();
  } catch (e) {
    if (e instanceof SeriesSearchError) throw e;
    const timeout = e instanceof DOMException && e.name === 'AbortError';
    throw new SeriesSearchError('network', timeout ? '時間がかかりすぎています。もう一度お試しください。' : '通信できませんでした。接続を確認してください。');
  } finally {
    clearTimeout(timer);
  }

  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) {
    throw new SeriesSearchError('parse', '取得した情報を読み取れませんでした。');
  }

  const items: RawSeriesItem[] = [];
  for (const el of Array.from(doc.getElementsByTagName('item'))) {
    const get = (tag: string): string | null => el.getElementsByTagName(tag)[0]?.textContent?.trim() || null;
    const isbnEl = Array.from(el.getElementsByTagName('dc:identifier')).find((n) => n.getAttribute('xsi:type') === 'dcndl:ISBN');
    const title = get('dc:title');
    if (!title) continue;
    items.push({
      title,
      volume: get('dcndl:volume'),
      isbnRaw: isbnEl?.textContent?.trim() || null,
      issued: get('dcterms:issued'),
      author: get('dc:creator')?.replace(/\s*[,，]\s*/g, '') ?? null,
      publisher: get('dc:publisher'),
    });
  }
  return { items, truncated: items.length >= NDL_PAGE_SIZE };
}
