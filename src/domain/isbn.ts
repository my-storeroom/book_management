export type IsbnResult =
  | { ok: true; isbn13: string }
  | { ok: false; reason: 'empty' | 'invalid' | 'not-book' };

function checkDigit13(first12: string): number {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(first12[i]) * (i % 2 === 0 ? 1 : 3);
  return (10 - (sum % 10)) % 10;
}

function isValidIsbn10(s: string): boolean {
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    const c = s[i];
    const v = c === 'X' ? 10 : Number(c);
    sum += (10 - i) * v;
  }
  return sum % 11 === 0;
}

/**
 * バーコードや手入力の文字列を、ハイフンなしのISBN-13にそろえる。
 *  - ISBN-13（978/979）：チェックデジットを検証
 *  - ISBN-10：検証して ISBN-13 に変換
 *  - それ以外の13桁（書籍JANの2段目 191/192 など）：書籍ではないとして除外
 */
export function normalizeIsbn(input: string): IsbnResult {
  const s = input.normalize('NFKC').replace(/[\s\-‐‑–]/g, '').toUpperCase();
  if (s === '') return { ok: false, reason: 'empty' };

  if (/^\d{13}$/.test(s)) {
    if (!s.startsWith('978') && !s.startsWith('979')) return { ok: false, reason: 'not-book' };
    if (checkDigit13(s.slice(0, 12)) !== Number(s[12])) return { ok: false, reason: 'invalid' };
    return { ok: true, isbn13: s };
  }

  if (/^\d{9}[\dX]$/.test(s)) {
    if (!isValidIsbn10(s)) return { ok: false, reason: 'invalid' };
    const first12 = `978${s.slice(0, 9)}`;
    return { ok: true, isbn13: `${first12}${checkDigit13(first12)}` };
  }

  return { ok: false, reason: 'invalid' };
}

export const ISBN_ERROR_MESSAGES = {
  empty: 'ISBNを入力してください。',
  invalid: 'ISBNとして正しくありません。桁数と数字を確認してください。',
  'not-book': '書籍のバーコード（978または979で始まる段）ではありません。',
} as const;
