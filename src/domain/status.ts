import { formatDateJa } from './date';
import type { Work, WorkStatus } from './types';

/** 続刊が出る予定のないステータス。次回発売予定日が空欄なのは、「未定」ではなく「続刊なし」 */
export const NO_SEQUEL_STATUSES: readonly WorkStatus[] = ['完結', '打ち切り・終了', '単発'];

export function hasNoSequel(status: WorkStatus): boolean {
  return NO_SEQUEL_STATUSES.includes(status);
}

/**
 * 次回発売予定日の表示。
 *  - 日付が入っていれば、日付（完結のあとに、短編集や外伝が出る場合も、続刊ありとして扱う）
 *  - 空欄で、完結・打ち切り・終了・単発なら「続刊なし」、それ以外は「発売日未定」
 */
export function nextReleaseText(work: Pick<Work, 'nextReleaseDate' | 'status'>): string {
  return formatDateJa(work.nextReleaseDate) ?? (hasNoSequel(work.status) ? '続刊なし' : '発売日未定');
}
