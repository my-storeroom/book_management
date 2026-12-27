import { describe, expect, it } from 'vitest';
import { hasNoSequel, nextReleaseText } from './status';
import { compareWorks } from './workSort';

describe('nextReleaseText', () => {
  it('日付があれば日付。完結などで日付がなければ「続刊なし」、それ以外は「発売日未定」', () => {
    expect(nextReleaseText({ nextReleaseDate: '2027-02-10', status: '完結' })).toBe('2027年02月10日'); // 完結後の外伝など
    expect(nextReleaseText({ nextReleaseDate: null, status: '完結' })).toBe('続刊なし');
    expect(nextReleaseText({ nextReleaseDate: null, status: '単発' })).toBe('続刊なし');
    expect(nextReleaseText({ nextReleaseDate: null, status: '打ち切り・終了' })).toBe('続刊なし');
    expect(nextReleaseText({ nextReleaseDate: null, status: '継続中' })).toBe('発売日未定');
    expect(nextReleaseText({ nextReleaseDate: null, status: '不明' })).toBe('発売日未定');
    expect(hasNoSequel('休載・休刊')).toBe(false);
  });
});

describe('compareWorks', () => {
  it('ふりがなの五十音順に並べる（漢字の字の順にはしない）。ふりがながなければ、タイトルをひらがなにして比べる', () => {
    const works = [
      { title: '猫の本', titleKana: 'ねこのほん' },
      { title: '犬の本', titleKana: 'いぬのほん' },
      { title: 'ウサギの本', titleKana: null },
      { title: '亜種', titleKana: 'あしゅ' },
    ];
    expect([...works].sort(compareWorks).map((w) => w.title)).toEqual(['亜種', '犬の本', 'ウサギの本', '猫の本']);
  });
});
