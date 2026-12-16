import { mergeInfo, parseGoogleBooks, parseOpenBd, type BookInfo, type PartialInfo } from './bookInfo';

const TIMEOUT_MS = 8000;

class HttpError extends Error {
  readonly status: number;
  constructor(status: number) {
    super(`HTTP ${status}`);
    this.status = status;
  }
}

/** 失敗の理由を、原因の切り分けに使える短い文字列にする */
function describeError(e: unknown): string {
  if (e instanceof DOMException && e.name === 'AbortError') return '時間切れ';
  if (e instanceof HttpError) return `HTTP ${e.status}`;
  if (e instanceof TypeError) return '接続できません（ブラウザの制限の可能性）';
  if (e instanceof SyntaxError) return '応答を解析できません';
  return '通信エラー';
}

async function fetchText(url: string): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new HttpError(res.status);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

async function fromOpenBd(isbn: string): Promise<PartialInfo | null> {
  const text = await fetchText(`https://api.openbd.jp/v1/get?isbn=${isbn}`);
  return parseOpenBd(JSON.parse(text));
}

async function fromGoogleBooks(isbn: string): Promise<PartialInfo | null> {
  const fields = 'items(volumeInfo(title,authors,publisher,publishedDate,imageLinks/thumbnail))';
  const text = await fetchText(
    `https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}&maxResults=1&fields=${encodeURIComponent(fields)}`,
  );
  return parseGoogleBooks(JSON.parse(text));
}

/** 国立国会図書館サーチ（OpenSearch）。RSS(XML) を解析する */
async function fromNdl(isbn: string): Promise<PartialInfo | null> {
  const text = await fetchText(`https://ndlsearch.ndl.go.jp/api/opensearch?isbn=${isbn}&cnt=1`);
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  const item = doc.getElementsByTagName('item')[0];
  if (!item) return null;
  const get = (tag: string): string | null => {
    const v = item.getElementsByTagName(tag)[0]?.textContent?.trim();
    return v ? v : null;
  };
  const issued = get('dcterms:issued');
  return {
    title: get('dc:title'),
    volume: get('dcndl:volume'),
    author: get('dc:creator')?.replace(/\s*[,，]\s*/g, '、') ?? null,
    publisher: get('dc:publisher'),
    releaseDate: issued && /^\d{4}-\d{2}-\d{2}$/.test(issued) ? issued : null,
    titleKana: get('dcndl:titleTranscription'),
  };
}

export interface LookupResult {
  info: BookInfo | null;
  /** どのAPIが成功・失敗したか（原因の切り分け用に画面に出す） */
  tried: { source: string; ok: boolean; error?: string }[];
}

const PROVIDERS: { source: string; run: (isbn: string) => Promise<PartialInfo | null> }[] = [
  { source: 'openBD', run: fromOpenBd },
  { source: '国会図書館', run: fromNdl },
  { source: 'Google Books', run: fromGoogleBooks },
];

/**
 * まず openBD に問い合わせ、タイトル・著者・出版社がそろっていればそれで終わる。
 * 足りない場合だけ、ほかのAPIに同時に問い合わせて補う（利用制限＝HTTP 429 を避けるため）。
 * 1つ失敗しても止めない。
 */
export async function lookupIsbn(isbn: string): Promise<LookupResult> {
  const tried: LookupResult['tried'] = [];
  const infos: (PartialInfo | null)[] = PROVIDERS.map(() => null);

  const run = async (index: number) => {
    const { source, run: fetcher } = PROVIDERS[index];
    try {
      infos[index] = await fetcher(isbn);
      tried.push({ source, ok: true });
    } catch (e) {
      tried.push({ source, ok: false, error: describeError(e) });
    }
  };

  await run(0);
  const first = infos[0];
  const complete = Boolean(first?.title && first.author && first.publisher);
  if (!complete) await Promise.all(PROVIDERS.slice(1).map((_, i) => run(i + 1)));

  const parts = PROVIDERS.map((p, i) => ({ source: p.source, info: infos[i] }));
  return { info: mergeInfo(isbn, parts), tried };
}
