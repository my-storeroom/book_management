import { mergeInfo, parseGoogleBooks, parseOpenBd, type BookInfo, type PartialInfo } from './bookInfo';

const TIMEOUT_MS = 8000;

async function fetchText(url: string): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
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

/** 複数のAPIに同時に問い合わせ、取得できた分をまとめる。1つ失敗しても止めない */
export async function lookupIsbn(isbn: string): Promise<LookupResult> {
  const settled = await Promise.allSettled(PROVIDERS.map((p) => p.run(isbn)));
  const tried: LookupResult['tried'] = [];
  const parts: { source: string; info: PartialInfo | null }[] = [];
  settled.forEach((r, i) => {
    const source = PROVIDERS[i].source;
    if (r.status === 'fulfilled') {
      tried.push({ source, ok: true });
      parts.push({ source, info: r.value });
    } else {
      const aborted = r.reason instanceof DOMException && r.reason.name === 'AbortError';
      tried.push({ source, ok: false, error: aborted ? '時間切れ' : '通信エラー' });
    }
  });
  return { info: mergeInfo(isbn, parts), tried };
}
