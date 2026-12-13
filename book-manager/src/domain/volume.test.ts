import { describe, expect, it } from 'vitest';
import { extractVolumeNumber } from './volume';

describe('extractVolumeNumber', () => {
  it('数字の巻数を取り出す', () => {
    expect(extractVolumeNumber('1巻')).toBe(1);
    expect(extractVolumeNumber('2.5巻')).toBe(2.5);
    expect(extractVolumeNumber('第３巻')).toBe(3);
    expect(extractVolumeNumber('10')).toBe(10);
  });
  it('数値でない巻名と空欄は null', () => {
    expect(extractVolumeNumber('短編集')).toBeNull();
    expect(extractVolumeNumber('番外編')).toBeNull();
    expect(extractVolumeNumber('')).toBeNull();
    expect(extractVolumeNumber(null)).toBeNull();
  });
});
