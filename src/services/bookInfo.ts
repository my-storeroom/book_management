/** 書籍情報APIの結果の型と、整形・統合の処理（通信はしない） */

export interface PartialInfo {
  title?: string | null;
  volume?: string | null;
  author?: string | null;
  publisher?: string | null;
  releaseDate?: string | null; // YYYY-MM-DD（日まで分かるものだけ）
  coverUrl?: string | null;
  titleKana?: string | null;
}

export interface BookInfo {
  isbn: string;
  title: string;
  volume: string | null;
  author: string | null;
  publisher: string | null;
  releaseDate: string | null;
  coverUrl: string | null;
  titleKana: string | null;
  sources: string[];
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null;
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);

/**
 * 日付を 'YYYY-MM-DD' にそろえる。
 *   '20240401' / '2024-04-01' / '2024/4/1' → '2024-04-01'
 *   '202404' / '2024-04' のように月までしか分からないものは、その月の1日として扱う
 *   年だけ・不正な日付は null
 */
export function normalizeDate(v: unknown): string | null {
  const s = str(v);
  if (!s) return null;
  let m = /^(\d{4})(\d{2})(\d{2})$/.exec(s) ?? /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
  let day = m ? Number(m[3]) : 1;
  if (!m) m = /^(\d{4})(\d{2})$/.exec(s) ?? /^(\d{4})[-/.](\d{1,2})$/.exec(s);
  if (!m) return null;
  const month = Number(m[2]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  day = Math.trunc(day);
  return `${m[1]}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** 月までしか分からない日付か（その月の1日として扱っていることを、画面で示すために使う） */
export function isMonthOnly(v: unknown): boolean {
  const s = str(v);
  return s !== null && (/^\d{6}$/.test(s) || /^\d{4}[-/.]\d{1,2}$/.test(s));
}

/** '山田／著 田中／絵' → '山田、田中'。'暁,なつめ／著' → '暁なつめ'（姓,名 の区切りのカンマは取る） */
export function cleanAuthor(v: unknown): string | null {
  const s = str(v);
  if (!s) return null;
  const parts = s
    .split(/[\s　]+/)
    .map((p) => p.replace(/[／/][^／/]*$/, '').replace(/[,，]/g, '').trim())
    .filter(Boolean);
  return parts.length ? [...new Set(parts)].join('、') : null;
}

export function parseOpenBd(json: unknown): PartialInfo | null {
  if (!Array.isArray(json) || !isObj(json[0])) return null;
  const item = json[0];
  const summary = isObj(item.summary) ? item.summary : null;
  if (!summary) return null;

  const onix = isObj(item.onix) ? item.onix : null;
  const detail = onix && isObj(onix.DescriptiveDetail) ? onix.DescriptiveDetail : null;
  const titleDetail = detail && isObj(detail.TitleDetail) ? detail.TitleDetail : null;
  const element = titleDetail && isObj(titleDetail.TitleElement) ? titleDetail.TitleElement : null;
  const titleText = element && isObj(element.TitleText) ? element.TitleText : null;

  return {
    title: str(summary.title),
    volume: str(summary.volume),
    author: cleanAuthor(summary.author),
    publisher: str(summary.publisher),
    releaseDate: normalizeDate(summary.pubdate),
    coverUrl: str(summary.cover),
    titleKana: titleText ? str(titleText.collationkey) : null,
  };
}

export function parseGoogleBooks(json: unknown): PartialInfo | null {
  if (!isObj(json) || !Array.isArray(json.items) || !isObj(json.items[0])) return null;
  const info = json.items[0].volumeInfo;
  if (!isObj(info)) return null;
  const authors = Array.isArray(info.authors) ? info.authors.filter((a): a is string => typeof a === 'string') : [];
  const links = isObj(info.imageLinks) ? info.imageLinks : null;
  const thumb = links ? str(links.thumbnail) : null;
  return {
    title: str(info.title),
    author: authors.length ? authors.join('、') : null,
    publisher: str(info.publisher),
    releaseDate: normalizeDate(info.publishedDate),
    coverUrl: thumb ? thumb.replace(/^http:/, 'https:').replace('&edge=curl', '') : null,
  };
}

/** 複数のAPIの結果を、項目ごとに先に挙げたものを優先して1つにまとめる。タイトルがなければ null */
export function mergeInfo(
  isbn: string,
  parts: { source: string; info: PartialInfo | null }[],
): BookInfo | null {
  const usable = parts.filter((p): p is { source: string; info: PartialInfo } => p.info !== null);
  const pick = (f: (i: PartialInfo) => string | null | undefined): string | null => {
    for (const p of usable) {
      const v = f(p.info);
      if (v) return v;
    }
    return null;
  };
  const title = pick((i) => i.title);
  if (!title) return null;
  return {
    isbn,
    title,
    volume: pick((i) => i.volume),
    author: pick((i) => i.author),
    publisher: pick((i) => i.publisher),
    releaseDate: pick((i) => i.releaseDate),
    coverUrl: pick((i) => i.coverUrl),
    titleKana: pick((i) => i.titleKana),
    sources: usable.filter((p) => p.info.title).map((p) => p.source),
  };
}
