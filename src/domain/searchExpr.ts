import { toHiragana } from './titleMatch';

/** 検索用の正規化：全角半角・大文字小文字・ひらがなとカタカナの違いを、なくす */
export function normalizeForSearch(s: string): string {
  return toHiragana(s.normalize('NFKC').toLowerCase());
}

/** 正規化ずみの文字列が、条件に合うか */
export type Matcher = (haystack: string) => boolean;

export interface CompiledSearch {
  matcher: Matcher;
  /** 検索語が空欄 */
  empty: boolean;
  /** 検索式として読み取れたか。読み取れないときは、空白で区切った語の「すべてを含む」検索に切り替える */
  valid: boolean;
}

type Token = { t: 'lp' } | { t: 'rp' } | { t: 'or' } | { t: 'and' } | { t: 'not' } | { t: 'term'; v: string };

/** 全角の括弧・コロン・空白は、正規化で半角になる。単語は、空白・括弧で区切る。"..." と 「...」 は、空白を含む語にする */
function tokenize(query: string): Token[] {
  const q = query.normalize('NFKC').toLowerCase();
  const out: Token[] = [];
  let i = 0;
  while (i < q.length) {
    const c = q[i];
    if (/\s/.test(c)) { i += 1; continue; }
    if (c === '(') { out.push({ t: 'lp' }); i += 1; continue; }
    if (c === ')') { out.push({ t: 'rp' }); i += 1; continue; }
    if (q.startsWith('not:', i)) { out.push({ t: 'not' }); i += 4; continue; }
    if (c === '"' || c === '「') {
      const close = c === '"' ? '"' : '」';
      const end = q.indexOf(close, i + 1);
      const text = q.slice(i + 1, end === -1 ? q.length : end);
      if (text) out.push({ t: 'term', v: toHiragana(text) });
      i = end === -1 ? q.length : end + 1;
      continue;
    }
    let j = i;
    while (j < q.length && !/\s/.test(q[j]) && q[j] !== '(' && q[j] !== ')') j += 1;
    const word = q.slice(i, j);
    i = j;
    if (word === 'or') out.push({ t: 'or' });
    else if (word === 'and') out.push({ t: 'and' });
    else out.push({ t: 'term', v: toHiragana(word) });
  }
  return out;
}

class ParseError extends Error {}

/**
 * 検索式。
 *   空白、または and   ＝ かつ（すべてに該当）
 *   or                ＝ または
 *   not:語 / not:(…)  ＝ 該当しない
 *   ( )  or  （ ）    ＝ まとまり
 * 優先順位は、not: → and（空白）→ or の順。
 */
function parse(tokens: Token[]): Matcher {
  let pos = 0;
  const peek = () => tokens[pos];

  const parseOr = (): Matcher => {
    let left = parseAnd();
    while (peek()?.t === 'or') {
      pos += 1;
      const l = left;
      const r = parseAnd();
      left = (h) => l(h) || r(h);
    }
    return left;
  };

  const startsUnary = (t: Token | undefined) => t !== undefined && (t.t === 'term' || t.t === 'lp' || t.t === 'not');

  const parseAnd = (): Matcher => {
    let left = parseUnary();
    for (;;) {
      if (peek()?.t === 'and') pos += 1;
      else if (!startsUnary(peek())) break;
      const l = left;
      const r = parseUnary();
      left = (h) => l(h) && r(h);
    }
    return left;
  };

  const parseUnary = (): Matcher => {
    const t = peek();
    if (!t) throw new ParseError('式が途中で終わっています');
    if (t.t === 'not') {
      pos += 1;
      const inner = parseUnary();
      return (h) => !inner(h);
    }
    if (t.t === 'lp') {
      pos += 1;
      const inner = parseOr();
      if (peek()?.t !== 'rp') throw new ParseError('括弧が閉じていません');
      pos += 1;
      return inner;
    }
    if (t.t === 'term') {
      pos += 1;
      const v = t.v;
      return (h) => h.includes(v);
    }
    throw new ParseError('式を読み取れません');
  };

  const m = parseOr();
  if (pos < tokens.length) throw new ParseError('式の最後に、余分なものがあります');
  return m;
}

export function compileSearch(query: string): CompiledSearch {
  if (query.trim() === '') return { matcher: () => true, empty: true, valid: true };
  try {
    return { matcher: parse(tokenize(query)), empty: false, valid: true };
  } catch (e) {
    if (!(e instanceof ParseError)) throw e;
    // 読み取れない式は、括弧や and・or・not: を除いた語の「すべてを含む」検索にする
    const terms = tokenize(query).flatMap((t) => (t.t === 'term' ? [t.v] : []));
    return { matcher: (h) => terms.every((t) => h.includes(t)), empty: false, valid: false };
  }
}
