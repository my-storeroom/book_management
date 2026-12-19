import type { NotifiedRow, NotifyKind, Snapshot } from './types';
import { formatDateJa } from './date';

export interface NotifyTarget {
  /** 通知済みの記録に使うID（書籍は書籍ID、作品の次回発売予定日は 'work:作品ID'） */
  key: string;
  date: string;
  workId: string;
  workTitle: string;
  label: string;
}

export interface DueNotification {
  target: NotifyTarget;
  kind: NotifyKind;
  daysLeft: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function daysBetween(from: string, to: string): number {
  const f = Date.parse(`${from}T00:00:00Z`);
  const t = Date.parse(`${to}T00:00:00Z`);
  return Math.round((t - f) / DAY_MS);
}

/** 発売までの日数に応じた通知の段階：当日／1日前／2〜7日前（7日前の通知） */
export function stageFor(daysLeft: number): NotifyKind | null {
  if (daysLeft === 0) return '当日';
  if (daysLeft === 1) return '1日前';
  if (daysLeft >= 2 && daysLeft <= 7) return '7日前';
  return null;
}

/** 通知の対象：未所有の書籍（発売日が今日以降）。作品の次回発売予定日も、同じ日付の書籍がなければ対象にする */
export function notifyTargets(snapshot: Snapshot, today: string): NotifyTarget[] {
  const works = new Map(snapshot.works.filter((w) => !w.deletedAt && !w.mergedInto).map((w) => [w.id, w]));
  const targets: NotifyTarget[] = [];

  for (const b of snapshot.books) {
    const w = works.get(b.workId);
    if (!w || b.deletedAt || b.ownState === '所有' || !b.releaseDate || b.releaseDate < today) continue;
    targets.push({ key: b.id, date: b.releaseDate, workId: w.id, workTitle: w.title, label: b.volumeLabel ?? b.title });
  }
  for (const w of works.values()) {
    if (!w.nextReleaseDate || w.nextReleaseDate < today) continue;
    const covered = targets.some((t) => t.workId === w.id && t.date === w.nextReleaseDate);
    if (!covered) {
      targets.push({ key: `work:${w.id}`, date: w.nextReleaseDate, workId: w.id, workTitle: w.title, label: w.nextReleaseVolume ?? '次回の発売' });
    }
  }
  return targets;
}

/**
 * 今、通知するもの。同じ書籍・同じ段階・同じ発売日の通知は1回だけ（発売日が変われば、また通知する）。
 * 開いたのが遅く、前の段階を逃した場合は、今の段階の通知だけを出す。
 */
export function dueNotifications(snapshot: Snapshot, today: string, notified: readonly NotifiedRow[]): DueNotification[] {
  const done = new Set(notified.map((n) => `${n.bookId}|${n.kind}|${n.targetDate}`));
  const out: DueNotification[] = [];
  for (const target of notifyTargets(snapshot, today)) {
    const daysLeft = daysBetween(today, target.date);
    const kind = stageFor(daysLeft);
    if (!kind || done.has(`${target.key}|${kind}|${target.date}`)) continue;
    out.push({ target, kind, daysLeft });
  }
  return out.sort((a, b) => a.daysLeft - b.daysLeft || a.target.workTitle.localeCompare(b.target.workTitle, 'ja'));
}

export function describeDue(d: DueNotification): string {
  const when = d.daysLeft === 0 ? '本日発売' : `${formatDateJa(d.target.date)}発売（あと${d.daysLeft}日）`;
  return `${d.target.workTitle}　${d.target.label}：${when}`;
}

const CLEANUP_DAYS = 30;

/** 発売日から30日以上たった、通知済みの記録（もう使わない） */
export function staleNotified(notified: readonly NotifiedRow[], today: string): NotifiedRow[] {
  return notified.filter((n) => daysBetween(n.targetDate, today) > CLEANUP_DAYS);
}
