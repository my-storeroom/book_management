import { describe, expect, it } from 'vitest';
import { appendTerm, defaultQuery, nextVolumeLabel, searchUrl } from './webSearch';

describe('webSearch', () => {
  it('検索語の初期値は「作品タイトル 新刊発売日」', () => {
    expect(defaultQuery({ title: '葬送のフリーレン' })).toBe('葬送のフリーレン 新刊発売日');
  });

  it('次の巻：登録済みの最大の巻数に1を足す（小数の巻・削除済み・数字でない巻は無視）', () => {
    const b = (volumeNumber: number | null, deletedAt: string | null = null) => ({ volumeNumber, deletedAt });
    expect(nextVolumeLabel([b(1), b(5), b(2.5), b(null)])).toBe('6巻');
    expect(nextVolumeLabel([b(5.5)])).toBe('6巻');
    expect(nextVolumeLabel([b(9, 'x'), b(3)])).toBe('4巻');
    expect(nextVolumeLabel([b(null)])).toBeNull();
    expect(nextVolumeLabel([])).toBeNull();
  });

  it('語を足す（重複しない）', () => {
    expect(appendTerm('作品 新刊発売日', '6巻')).toBe('作品 新刊発売日 6巻');
    expect(appendTerm('作品 6巻', '6巻')).toBe('作品 6巻');
    expect(appendTerm('', '作者')).toBe('作者');
  });

  it('検索のアドレスは、語をエンコードして作る', () => {
    expect(searchUrl(' 作品 新刊発売日 ')).toBe(`https://www.google.com/search?q=${encodeURIComponent('作品 新刊発売日')}`);
  });
});
