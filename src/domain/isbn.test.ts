import { describe, expect, it } from 'vitest';
import { normalizeIsbn } from './isbn';

describe('normalizeIsbn', () => {
  it('ISBN-13 をそのまま返す（ハイフン・全角も可）', () => {
    expect(normalizeIsbn('9784065192825')).toEqual({ ok: true, isbn13: '9784065192825' });
    expect(normalizeIsbn('978-4-06-519282-5')).toEqual({ ok: true, isbn13: '9784065192825' });
    expect(normalizeIsbn('９７８４０６５１９２８２５')).toEqual({ ok: true, isbn13: '9784065192825' });
  });
  it('ISBN-10 を ISBN-13 に変換する', () => {
    expect(normalizeIsbn('4-06-519282-X')).toEqual({ ok: true, isbn13: '9784065192825' });
    expect(normalizeIsbn('4003101014')).toEqual({ ok: true, isbn13: '9784003101018' });
  });
  it('チェックデジットの誤り・桁数の誤りは invalid', () => {
    expect(normalizeIsbn('9784065192826')).toEqual({ ok: false, reason: 'invalid' });
    expect(normalizeIsbn('12345')).toEqual({ ok: false, reason: 'invalid' });
  });
  it('書籍JANの2段目（191/192）は書籍ではない扱い', () => {
    expect(normalizeIsbn('1920123045678')).toEqual({ ok: false, reason: 'not-book' });
  });
  it('空欄は empty', () => {
    expect(normalizeIsbn('  ')).toEqual({ ok: false, reason: 'empty' });
  });
});
