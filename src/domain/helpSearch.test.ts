import { describe, expect, it } from 'vitest';
import { faqLayout, matchesQuery } from './helpSearch';

describe('helpSearch', () => {
  it('空白で区切った語がすべて含まれていれば一致する（ひらがな・カタカナ・全角半角の違いは無視）', () => {
    expect(matchesQuery('バーコードを読み取る', 'ばーこーど')).toBe(true);
    expect(matchesQuery('ISBNを入力', 'isbn 入力')).toBe(true);
    expect(matchesQuery('ＩＳＢＮを入力', 'isbn')).toBe(true);
    expect(matchesQuery('バーコードを読み取る', 'ゴミ箱')).toBe(false);
    expect(matchesQuery('何でも', '')).toBe(true);
  });

  it('Q&Aは、10件以下なら一覧、11件以上ならカテゴリー分け', () => {
    expect(faqLayout(10)).toBe('list');
    expect(faqLayout(11)).toBe('categorized');
  });
});
