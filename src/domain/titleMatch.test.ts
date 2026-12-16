import { describe, expect, it } from 'vitest';
import { looksLikeVolume, resolveTitle } from './titleMatch';

const works = [
  { id: 'w1', title: 'ゆるキャン△', aliases: null },
  { id: 'w2', title: '葬送のフリーレン', aliases: 'Frieren|フリーレン' },
];

describe('resolveTitle', () => {
  it('既存の作品名で始まるタイトルは、その作品にして残りを巻数にする', () => {
    expect(resolveTitle('ゆるキャン△ 3巻', works)).toEqual({ workTitle: 'ゆるキャン△', volumeLabel: '3巻', matchedWorkId: 'w1' });
    expect(resolveTitle('ゆるキャン△ 特装版 3', works).volumeLabel).toBe('特装版 3');
  });
  it('別名にも一致する', () => {
    expect(resolveTitle('Frieren 14', works)).toMatchObject({ workTitle: '葬送のフリーレン', matchedWorkId: 'w2' });
  });
  it('全角半角・空白の違いを無視して照合する', () => {
    expect(resolveTitle('ゆるキャン△　１', works).matchedWorkId).toBe('w1');
  });
  it('既存になくても、末尾が巻数なら分ける', () => {
    expect(resolveTitle('ONE PIECE 105', works)).toEqual({ workTitle: 'ONE PIECE', volumeLabel: '105', matchedWorkId: null });
    expect(resolveTitle('作品名 特装版 3巻', works).workTitle).toBe('作品名');
  });
  it('判定できなければタイトル全体を作品名にする。空白のないタイトルは分けない', () => {
    expect(resolveTitle('不思議な本のタイトル', works)).toEqual({ workTitle: '不思議な本のタイトル', volumeLabel: null, matchedWorkId: null });
    expect(resolveTitle('ゆるキャン△1', []).workTitle).toBe('ゆるキャン△1');
  });
  it('「作品名. 2年生編7」のような形式を、作品名と巻名に分ける', () => {
    expect(resolveTitle('ようこそ実力至上主義の教室へ. 2年生編7', [])).toEqual({
      workTitle: 'ようこそ実力至上主義の教室へ', volumeLabel: '2年生編7', matchedWorkId: null,
    });
    const works = [{ id: 'w9', title: 'ようこそ実力至上主義の教室へ', aliases: null }];
    expect(resolveTitle('ようこそ実力至上主義の教室へ. 2年生編9.5', works)).toEqual({
      workTitle: 'ようこそ実力至上主義の教室へ', volumeLabel: '2年生編9.5', matchedWorkId: 'w9',
    });
  });
  it('巻数に見えないAPIの値（文庫の分類記号など）は使わない', () => {
    expect(resolveTitle('葬送のフリーレン', works, 'き-05-28').volumeLabel).toBeNull();
  });
  it('APIの巻数を、巻数・巻名の候補にする', () => {
    expect(resolveTitle('葬送のフリーレン', works, '14').volumeLabel).toBe('14');
  });
});

describe('looksLikeVolume', () => {
  it('巻数・版などの語を判定する', () => {
    for (const t of ['1', '2.5', '第3巻', '短編集', '特装版', '上', 'Vol.3']) expect(looksLikeVolume(t)).toBe(true);
    for (const t of ['エイティシックス', '桜']) expect(looksLikeVolume(t)).toBe(false);
  });
});
