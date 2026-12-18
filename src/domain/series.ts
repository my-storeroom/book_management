import { normalizeIsbn } from './isbn';
import { normalizeTitle, halfWidthDigits, looksLikeVolume, resolveTitle, type WorkRef } from './titleMatch';
import { extractVolumeNumber } from './volume';
import type { Book, Work } from './types';
import { normalizeDate } from '../services/bookInfo';

/** 書誌データベースから取得した1件（APIの形式に依存しない形） */
export interface RawSeriesItem {
  title: string;
  volume: string | null;
  isbnRaw: string | null;
  issued: string | null;
  author: string | null;
  publisher: string | null;
}

export interface SeriesCandidate {
  isbn: string;
  title: string;
  volumeLabel: string | null;
  releaseDate: string | null; // 日まで分かるものだけ
  issuedText: string | null; // 取得した刊行日（年月のみのこともある）
  author: string | null;
  publisher: string | null;
  /** 初期状態で追加の対象にするか（同じ作品の通常の巻に見えるもの） */
  selected: boolean;
}

/**
 * 取得した一覧から、この作品の追加候補を作る。
 *  - ISBNが正しいものだけ。同じISBNは1件にまとめる。登録済みのISBNは除く
 *  - タイトルが作品名で始まるものだけ（別の作品を除く）
 *  - 作品名のあとが巻数に見えるものは初期選択、スピンオフや特装版などは未選択（あとで選べる）
 */
export interface CandidateStats {
  total: number;
  noIsbn: number;
  otherTitle: number;
  registered: number;
}

export function buildCandidates(
  raw: readonly RawSeriesItem[],
  work: Pick<Work, 'id' | 'title' | 'aliases'>,
  activeWorks: readonly WorkRef[],
  existingIsbns: ReadonlySet<string>,
): SeriesCandidate[] {
  return buildCandidatesWithStats(raw, work, activeWorks, existingIsbns).candidates;
}

/** 候補と、除いた件数の内訳（候補が0件のとき、理由を画面に出すため） */
export function buildCandidatesWithStats(
  raw: readonly RawSeriesItem[],
  work: Pick<Work, 'id' | 'title' | 'aliases'>,
  activeWorks: readonly WorkRef[],
  existingIsbns: ReadonlySet<string>,
): { candidates: SeriesCandidate[]; stats: CandidateStats } {
  const stats: CandidateStats = { total: raw.length, noIsbn: 0, otherTitle: 0, registered: 0 };
  const names = [work.title, ...(work.aliases ? work.aliases.split('|') : [])].map(normalizeTitle).filter(Boolean);
  const seen = new Set<string>();
  const out: SeriesCandidate[] = [];

  for (const item of raw) {
    const n = item.isbnRaw ? normalizeIsbn(item.isbnRaw) : null;
    if (!n || !n.ok) { stats.noIsbn += 1; continue; }
    const isbn = n.isbn13;
    if (seen.has(isbn)) continue;
    if (existingIsbns.has(isbn)) { stats.registered += 1; seen.add(isbn); continue; }

    const titleKey = normalizeTitle(item.title);
    if (!names.some((nm) => titleKey.startsWith(nm))) { stats.otherTitle += 1; continue; }
    seen.add(isbn);

    const volume = item.volume ? halfWidthDigits(item.volume.trim()) : null;
    const fullTitle = volume && !item.title.includes(volume) ? `${item.title} ${volume}` : item.title;
    const r = resolveTitle(fullTitle, activeWorks, volume);
    const label = r.volumeLabel ? halfWidthDigits(r.volumeLabel) : null;
    const plain = r.matchedWorkId === work.id && (label === null || looksLikeVolume(label));

    out.push({
      isbn, title: fullTitle, volumeLabel: label, releaseDate: normalizeDate(item.issued),
      issuedText: item.issued, author: item.author, publisher: item.publisher, selected: plain,
    });
  }

  const candidates = out.sort((a, b) => {
    const av = extractVolumeNumber(a.volumeLabel);
    const bv = extractVolumeNumber(b.volumeLabel);
    if (av !== null && bv !== null) return av - bv;
    if (av !== null) return -1;
    if (bv !== null) return 1;
    return a.title.localeCompare(b.title, 'ja');
  });
  return { candidates, stats };
}

/** 選んだ候補を、未所有の書籍にする */
export function candidatesToBooks(
  picked: readonly SeriesCandidate[],
  workId: string,
  now: string,
  newId: () => string,
): Book[] {
  return picked.map((c) => ({
    id: newId(), workId, title: c.title, volumeLabel: c.volumeLabel,
    volumeNumber: extractVolumeNumber(c.volumeLabel), manualOrder: null, isbn: c.isbn,
    releaseDate: c.releaseDate, prevReleaseDate: null, ownState: '未所有', note: null, coverUrl: null,
    createdAt: now, updatedAt: now, version: 1, deletedAt: null,
  }));
}
