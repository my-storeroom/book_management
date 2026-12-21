import { buildCandidatesWithStats, type RawSeriesItem } from './series';
import type { Snapshot, Work, WorkStatus } from './types';

/** 新刊のチェック対象：次の巻が出たら買う予定の作品（完結・打ち切り・終了は対象外） */
export const CHECK_STATUSES: readonly WorkStatus[] = ['継続中', '休載・休刊', '不明'];

/** 同じ作品を、続けて確認しない間隔（時間）。1日1回程度 */
export const CHECK_INTERVAL_HOURS = 20;

export interface NewReleaseCandidate {
  workId: string;
  workTitle: string;
  isbn: string;
  title: string;
  volumeLabel: string | null;
  /** 発売日（月までしか分からないときは、その月の1日） */
  releaseDate: string | null;
  issuedText: string | null;
  dateIsApprox: boolean;
  publisher: string | null;
  author: string | null;
  foundAt: string;
}

export function checkTargets(snapshot: Snapshot): Work[] {
  return snapshot.works.filter((w) => !w.deletedAt && !w.mergedInto && CHECK_STATUSES.includes(w.status));
}

/**
 * 今回確認する作品を選ぶ。最後に確認してから間隔が空いたものを、確認が古い順（未確認が先）に、limit 件まで。
 * force（手動の確認）のときは、間隔にかかわらず選ぶ。
 */
export function pickCheckBatch(
  targets: readonly Work[],
  lastChecked: Readonly<Record<string, string>>,
  now: Date,
  limit: number,
  force = false,
): Work[] {
  const limitMs = CHECK_INTERVAL_HOURS * 60 * 60 * 1000;
  return targets
    .filter((w) => force || !lastChecked[w.id] || now.getTime() - new Date(lastChecked[w.id]).getTime() >= limitMs)
    .sort((a, b) => (lastChecked[a.id] ?? '').localeCompare(lastChecked[b.id] ?? '') || a.title.localeCompare(b.title, 'ja'))
    .slice(0, limit);
}

/**
 * 取得した一覧から、この作品の新刊を選ぶ。
 *  - 登録済みのISBN（削除済みを含む）、別のタイトル、同じ巻の別版、通常の巻に見えないものは除く
 *  - 発売日が今日以降のもの、または、登録済みの最大の巻数より大きい巻
 */
export function findNewReleases(
  work: Work,
  raw: readonly RawSeriesItem[],
  snapshot: Snapshot,
  today: string,
  now: string,
): NewReleaseCandidate[] {
  const existing = new Set(snapshot.books.filter((b) => b.isbn).map((b) => b.isbn as string));
  const activeWorks = snapshot.works.filter((w) => !w.deletedAt && !w.mergedInto);
  const { candidates } = buildCandidatesWithStats(raw, work, activeWorks, existing);

  const volumes = snapshot.books
    .filter((b) => b.workId === work.id && !b.deletedAt && b.volumeNumber !== null)
    .map((b) => b.volumeNumber as number);
  const maxVolume = volumes.length ? Math.max(...volumes) : null;

  return candidates
    .filter((c) => c.selected && c.note === null)
    .filter((c) => {
      const future = c.releaseDate !== null && c.releaseDate >= today;
      const v = c.volumeLabel ? Number.parseFloat(c.volumeLabel.replace(/^\D*/, '')) : Number.NaN;
      const newerVolume = maxVolume !== null && Number.isFinite(v) && v > maxVolume;
      return future || newerVolume;
    })
    .map((c) => ({
      workId: work.id, workTitle: work.title, isbn: c.isbn, title: c.title, volumeLabel: c.volumeLabel,
      releaseDate: c.releaseDate, issuedText: c.issuedText, dateIsApprox: c.dateIsApprox,
      publisher: c.publisher, author: c.author, foundAt: now,
    }));
}
