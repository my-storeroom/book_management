import { describe, expect, it } from 'vitest';
import { cleanAuthor, isMonthOnly, mergeInfo, normalizeDate, parseGoogleBooks, parseOpenBd } from './bookInfo';

describe('bookInfo', () => {
  it('日付を整える（月までしか分からないものは、その月の1日。年だけ・不正な日付は null）', () => {
    expect(normalizeDate('20240401')).toBe('2024-04-01');
    expect(normalizeDate('2024-4-1')).toBe('2024-04-01');
    expect(normalizeDate('2024-04')).toBe('2024-04-01');
    expect(normalizeDate('202412')).toBe('2024-12-01');
    expect(normalizeDate('2024')).toBeNull();
    expect(normalizeDate('2024-13')).toBeNull();
    expect(normalizeDate('')).toBeNull();
    expect(isMonthOnly('2024-04')).toBe(true);
    expect(isMonthOnly('2024-04-02')).toBe(false);
  });

  it('著者の役割表記を取り除く', () => {
    expect(cleanAuthor('山田太郎／著 田中花子／絵')).toBe('山田太郎、田中花子');
    expect(cleanAuthor('暁,なつめ／著 三嶋,くろね／イラスト')).toBe('暁なつめ、三嶋くろね');
  });

  it('openBD の応答を読む（見つからなければ null）', () => {
    expect(parseOpenBd([null])).toBeNull();
    const r = parseOpenBd([{ summary: { title: 'タイトル 3', volume: '3', publisher: '出版社', pubdate: '20240401', author: '作者／著', cover: 'https://c/x.jpg' } }]);
    expect(r).toMatchObject({ title: 'タイトル 3', volume: '3', releaseDate: '2024-04-01', author: '作者' });
  });

  it('Google Books の応答を読む', () => {
    const r = parseGoogleBooks({ items: [{ volumeInfo: { title: 'T', authors: ['A', 'B'], publishedDate: '2020-01-02', imageLinks: { thumbnail: 'http://x/y&edge=curl' } } }] });
    expect(r).toMatchObject({ title: 'T', author: 'A、B', releaseDate: '2020-01-02', coverUrl: 'https://x/y' });
  });

  it('項目ごとに先のAPIを優先して統合し、タイトルがなければ null', () => {
    const merged = mergeInfo('978', [
      { source: 'A', info: { title: 'タイトルA', publisher: null } },
      { source: 'B', info: { title: 'タイトルB', publisher: '出版B', author: '作者B' } },
      { source: 'C', info: null },
    ]);
    expect(merged).toMatchObject({ title: 'タイトルA', publisher: '出版B', author: '作者B', sources: ['A', 'B'] });
    expect(mergeInfo('978', [{ source: 'A', info: { publisher: 'x' } }])).toBeNull();
  });
});
