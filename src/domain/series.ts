import { normalizeIsbn } from './isbn';
import { compactVolumeLabel, normalizeTitle, halfWidthDigits, looksLikeVolume, resolveTitle, type WorkRef } from './titleMatch';
import { extractVolumeNumber } from './volume';
import type { Book, Work } from './types';
import { isMonthOnly, normalizeDate } from '../services/bookInfo';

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
  releaseDate: string | null; // 月までしか分からない場合は、その月の1日
  issuedText: string | null; // 取得した刊行日（年月のみのこともある）
  /** 月までしか分からず、1日として扱っているか */
  dateIsApprox: boolean;
  author: string | null;
  publisher: string | null;
  /** 初期状態で追加の対象にするか（同じ作品の通常の巻に見えるもの） */
  selected: boolean;
  /** 未選択の理由：duplicate＝同じ巻が複数ある（別の版・重版の可能性）、other＝通常の巻ではない可能性 */
  note: 'duplicate' | 'other' | null;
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
  /** 同じ巻が複数あったため、未選択にした件数 */
  duplicates: number;
}

type WorkForSeries = Pick<Work, 'id' | 'title' | 'aliases'> & { publisher?: string | null };

export function buildCandidates(
  raw: readonly RawSeriesItem[],
  work: WorkForSeries,
  activeWorks: readonly WorkRef[],
  existingIsbns: ReadonlySet<string>,
): SeriesCandidate[] {
  return buildCandidatesWithStats(raw, work, activeWorks, existingIsbns).candidates;
}

/** 候補と、除いた件数の内訳（候補が0件のとき、理由を画面に出すため） */
export function buildCandidatesWithStats(
  raw: readonly RawSeriesItem[],
  work: WorkForSeries,
  activeWorks: readonly WorkRef[],
  existingIsbns: ReadonlySet<string>,
): { candidates: SeriesCandidate[]; stats: CandidateStats } {
  const stats: CandidateStats = { total: raw.length, noIsbn: 0, otherTitle: 0, registered: 0, duplicates: 0 };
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
    const label = r.volumeLabel ? compactVolumeLabel(halfWidthDigits(r.volumeLabel)) : null;
    const plain = r.matchedWorkId === work.id && (label === null || looksLikeVolume(label));

    out.push({
      isbn, title: fullTitle, volumeLabel: label, releaseDate: normalizeDate(item.issued),
      issuedText: item.issued, dateIsApprox: isMonthOnly(item.issued), author: item.author, publisher: item.publisher, selected: plain,
      note: plain ? null : 'other',
    });
  }

  markDuplicateVolumes(out, work.publisher ?? null, stats);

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

/**
 * 同じ巻（巻数が同じ）の候補が複数あるときは、1件だけを初期選択にし、ほかは未選択にする。
 * 選ぶ基準：通常の巻に見えるもの → 作品の出版社と同じもの → 刊行年月がいちばん古いもの（初版に近い版）
 */
function markDuplicateVolumes(list: SeriesCandidate[], publisher: string | null, stats: CandidateStats): void {
  const groups = new Map<number, SeriesCandidate[]>();
  for (const c of list) {
    const v = extractVolumeNumber(c.volumeLabel);
    if (v === null) continue;
    const g = groups.get(v);
    if (g) g.push(c); else groups.set(v, [c]);
  }
  const pub = publisher ? normalizeTitle(publisher) : null;
  const issuedKey = (c: SeriesCandidate) => c.issuedText ?? '9999';

  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const ranked = [...group].sort((a, b) => {
      if (a.selected !== b.selected) return a.selected ? -1 : 1;
      const ap = pub !== null && a.publisher !== null && normalizeTitle(a.publisher) === pub;
      const bp = pub !== null && b.publisher !== null && normalizeTitle(b.publisher) === pub;
      if (ap !== bp) return ap ? -1 : 1;
      return issuedKey(a) < issuedKey(b) ? -1 : issuedKey(a) > issuedKey(b) ? 1 : 0;
    });
    for (const c of ranked.slice(1)) {
      if (c.selected) stats.duplicates += 1;
      c.selected = false;
      c.note = 'duplicate';
    }
  }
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
