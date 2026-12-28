import { describe, expect, it } from 'vitest';
import { compileSearch, normalizeForSearch } from './searchExpr';

const test = (query: string, text: string) => compileSearch(query).matcher(normalizeForSearch(text));

describe('検索式', () => {
  it('空白で区切った語は、すべてを含む（AND）。全角半角・ひらがなカタカナの違いは無視する', () => {
    expect(test('あい ただ', 'あいと ただの')).toBe(true);
    expect(test('あい ただ', 'あいだけ')).toBe(false);
    expect(test('アイ', 'あい')).toBe(true);
    expect(test('', '何でも')).toBe(true);
    expect(compileSearch('  ').empty).toBe(true);
  });

  it('or：どれかを含む。and：両方を含む（大文字も可）', () => {
    expect(test('あい or きえ', 'きえた')).toBe(true);
    expect(test('あい OR きえ', 'くう')).toBe(false);
    expect(test('あい and きえ', 'あい きえ')).toBe(true);
    expect(test('あい AND きえ', 'あいだけ')).toBe(false);
  });

  it('例1：「（あい or きえ） ただ」＝ あいまたはきえ、かつ ただ（全角の括弧も使える）', () => {
    const q = '（あい or きえ） ただ';
    expect(test(q, 'あい ただ')).toBe(true);
    expect(test(q, 'きえ ただ')).toBe(true);
    expect(test(q, 'あい')).toBe(false);
    expect(test(q, 'ただ')).toBe(false);
  });

  it('例2：「not:（あい and きえ）or not:ただ」＝ あいときえの両方には該当しない、または、ただに該当しない', () => {
    const q = 'not:（あい and きえ）or not:ただ';
    expect(test(q, 'あい きえ ただ')).toBe(false); // 両方に該当し、ただにも該当 → どちらも満たさない
    expect(test(q, 'あい ただ')).toBe(true); // あいときえの両方には該当しない
    expect(test(q, 'あい きえ')).toBe(true); // ただに該当しない
    expect(test(q, 'くう')).toBe(true);
  });

  it('not: は、直後の語やまとまりだけに効き、優先順位は、not: → and（空白）→ or', () => {
    expect(test('not:あい きえ', 'きえ')).toBe(true);
    expect(test('not:あい きえ', 'あい きえ')).toBe(false);
    expect(test('あい or きえ ただ', 'あい')).toBe(true); // あい or (きえ and ただ)
    expect(test('あい or きえ ただ', 'きえ')).toBe(false);
    expect(test('not:not:あい', 'あい')).toBe(true);
  });

  it('"..." と 「...」 は、空白を含む語として探す。andやnotという語を含む普通の語は、そのまま探せる', () => {
    expect(test('"あい きえ"', 'あい きえ')).toBe(true);
    expect(test('"あい きえ"', 'あい くう きえ')).toBe(false);
    expect(test('「あい きえ」', 'あい きえ')).toBe(true);
    expect(test('android', 'android 入門')).toBe(true);
    expect(test('notebook', 'notebook')).toBe(true);
  });

  it('読み取れない式は、通常の検索（すべてを含む）に切り替わり、valid が false になる', () => {
    const c = compileSearch('（あい or きえ');
    expect(c.valid).toBe(false);
    expect(c.matcher(normalizeForSearch('あい きえ'))).toBe(true);
    expect(compileSearch('あい or').valid).toBe(false);
    expect(compileSearch('not:').valid).toBe(false);
    expect(compileSearch('あい )').valid).toBe(false);
    expect(compileSearch('(あい or きえ) ただ').valid).toBe(true);
  });
});
