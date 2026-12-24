import type { RawSeriesItem } from '../domain/series';

export class SeriesSearchError extends Error {
  readonly code: 'rate' | 'network' | 'timeout' | 'parse';
  constructor(code: 'rate' | 'network' | 'timeout' | 'parse', message: string) {
    super(message);
    this.code = code;
  }
}

const TIMEOUT_MS = 15000;
export const NDL_PAGE_SIZE = 200;

export interface FetchOptions {
  /** 取得する件数の上限 */
  count?: number;
  /** 1回の問い合わせの、時間切れまでの時間（ミリ秒） */
  timeoutMs?: number;
}

/**
 * 国立国会図書館サーチ（OpenSearch）で、タイトルから図書を探す。
 * 2024年のリニューアル後は、資料種別を mediatype=books のように指定し、
 * 図書・巻号の書誌だけを dpgroupid=book で絞る。0件のときは、絞り込みなしでもう一度探す。
 */
const ATTEMPTS = ['&mediatype=books&dpgroupid=book', ''];

export interface SeriesFetchResult {
  items: RawSeriesItem[];
  truncated: boolean;
}

async function fetchOnce(title: string, extra: string, opts: FetchOptions): Promise<RawSeriesItem[]> {
  const url = `https://ndlsearch.ndl.go.jp/api/opensearch?title=${encodeURIComponent(title)}&cnt=${opts.count ?? NDL_PAGE_SIZE}${extra}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? TIMEOUT_MS);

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
    throw timeout
      ? new SeriesSearchError('timeout', '時間がかかりすぎています。もう一度お試しください。')
      : new SeriesSearchError('network', '通信できませんでした。接続を確認してください。');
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
    const itemTitle = get('dc:title');
    if (!itemTitle) continue;
    items.push({
      title: itemTitle,
      volume: get('dcndl:volume'),
      isbnRaw: isbnEl?.textContent?.trim() || null,
      issued: get('dcterms:issued'),
      author: get('dc:creator')?.replace(/\s*[,，]\s*/g, '') ?? null,
      publisher: get('dc:publisher'),
    });
  }
  return items;
}

export async function fetchSeriesFromNdl(title: string, opts: FetchOptions = {}): Promise<SeriesFetchResult> {
  const count = opts.count ?? NDL_PAGE_SIZE;
  let items: RawSeriesItem[] = [];
  for (const extra of ATTEMPTS) {
    items = await fetchOnce(title, extra, opts);
    if (items.length > 0) break;
  }
  return { items, truncated: items.length >= count };
}
