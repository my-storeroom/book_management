import { countBooks } from './counts';
import { compileSearch, normalizeForSearch } from './searchExpr';
import { hasNoSequel } from './status';
import { toHiragana } from './titleMatch';
import { workSortKey } from './workSort';
import { WORK_STATUSES, type Snapshot, type Work, type WorkStatus } from './types';

export type SortKey = 'title' | 'release' | 'author' | 'publisher' | 'owned';
export type Dir = 'asc' | 'desc';

export interface ListParams {
  /** 検索（タイトル・作者・出版社・ふりがな・別名）。検索式（and・or・not:・括弧）が使える */
  q: string;
  /** 除外：タイトル・作者・出版社・ふりがな・別名に、当てはまる作品を除く */
  ex: string;
  /** メモ検索：作品メモ・発売情報メモに、当てはまる作品だけ */
  memo: string;
  /** メモの除外：作品メモ・発売情報メモに、当てはまる作品を除く */
  xmemo: string;
  sort: SortKey;
  dir: Dir;
  own: '' | 'unowned' | 'owned';
  date: '' | 'set' | 'unset';
  status: '' | WorkStatus;
  page: number;
}

export const DEFAULT_PARAMS: ListParams = {
  q: '', ex: '', memo: '', xmemo: '', sort: 'title', dir: 'asc', own: '', date: '', status: '', page: 1,
};

const SORT_KEYS: readonly SortKey[] = ['title', 'release', 'author', 'publisher', 'owned'];

export function parseParams(sp: URLSearchParams): ListParams {
  const sort = sp.get('sort') as SortKey | null;
  const own = sp.get('own');
  const date = sp.get('date');
  const status = sp.get('status');
  const page = Number.parseInt(sp.get('page') ?? '1', 10);
  return {
    q: sp.get('q') ?? '',
    ex: sp.get('ex') ?? '',
    memo: sp.get('memo') ?? '',
    xmemo: sp.get('xmemo') ?? '',
    sort: sort && SORT_KEYS.includes(sort) ? sort : DEFAULT_PARAMS.sort,
    dir: sp.get('dir') === 'desc' ? 'desc' : 'asc',
    own: own === 'unowned' || own === 'owned' ? own : '',
    date: date === 'set' || date === 'unset' ? date : '',
    status: status && (WORK_STATUSES as readonly string[]).includes(status) ? (status as WorkStatus) : '',
    page: Number.isFinite(page) && page >= 1 ? page : 1,
  };
}

/** 初期値と同じものは URL に含めない */
export function toSearchParams(p: ListParams): URLSearchParams {
  const sp = new URLSearchParams();
  if (p.q) sp.set('q', p.q);
  if (p.ex) sp.set('ex', p.ex);
  if (p.memo) sp.set('memo', p.memo);
  if (p.xmemo) sp.set('xmemo', p.xmemo);
  if (p.sort !== DEFAULT_PARAMS.sort) sp.set('sort', p.sort);
  if (p.dir !== DEFAULT_PARAMS.dir) sp.set('dir', p.dir);
  if (p.own) sp.set('own', p.own);
  if (p.date) sp.set('date', p.date);
  if (p.status) sp.set('status', p.status);
  if (p.page > 1) sp.set('page', String(p.page));
  return sp;
}

export interface WorkRow {
  work: Work;
  /** 所有冊数（発売前を除く。一覧の「所有冊数／総冊数」用） */
  owned: number;
  /** 所持している冊数すべて（発売前の予約分を含む） */
  ownedAll: number;
  total: number;
  unowned: number;
  nextDate: string | null;
  /** 発売予定日順の並びのグループ：1 日付あり / 2 日付未定（次回の巻数やメモあり）/ 3 予定なし / 4 完結 */
  group: 1 | 2 | 3 | 4;
  searchText: string;
  /** 作品メモ・発売情報メモ（メモの検索用） */
  memoText: string;
  titleKey: string;
}

const norm = (s: string | null | undefined): string => toHiragana((s ?? '').normalize('NFKC').toLowerCase());

export function buildRows(snapshot: Snapshot, today: string): WorkRow[] {
  const byWork = new Map<string, Snapshot['books']>();
  for (const b of snapshot.books) {
    if (b.deletedAt) continue;
    const list = byWork.get(b.workId);
    if (list) list.push(b);
    else byWork.set(b.workId, [b]);
  }

  return snapshot.works
    .filter((w) => !w.deletedAt && !w.mergedInto)
    .map((work) => {
      const mine = byWork.get(work.id) ?? [];
      const c = countBooks(mine, today);
      const ownedAll = mine.filter((b) => b.ownState === '所有').length;
      const nextDate = work.nextReleaseDate;
      const group: WorkRow['group'] = nextDate
        ? 1
        : work.status === '完結'
          ? 4
          : work.nextReleaseVolume || work.releaseNote
            ? 2
            : 3;
      return {
        work, owned: c.owned, ownedAll, total: c.total, unowned: c.unowned, nextDate, group,
        searchText: norm([work.title, work.titleKana, work.author, work.publisher, work.aliases].filter(Boolean).join(' ')),
        memoText: normalizeForSearch([work.note, work.releaseNote].filter(Boolean).join('\n')),
        titleKey: workSortKey(work),
      };
    });
}

export function filterRows(rows: readonly WorkRow[], p: ListParams): WorkRow[] {
  const q = compileSearch(p.q);
  const ex = compileSearch(p.ex);
  const memo = compileSearch(p.memo);
  const xmemo = compileSearch(p.xmemo);
  return rows.filter((r) => {
    if (!q.empty && !q.matcher(r.searchText)) return false;
    if (!ex.empty && ex.matcher(r.searchText)) return false;
    if (!memo.empty && !memo.matcher(r.memoText)) return false;
    if (!xmemo.empty && xmemo.matcher(r.memoText)) return false;
    if (p.own === 'unowned' && r.unowned <= 0) return false;
    if (p.own === 'owned' && r.owned <= 0) return false;
    if (p.date === 'set' && !r.nextDate) return false;
    // 「未定」は、続刊が出る可能性があって、日付がないもの（完結・打ち切り・終了・単発は、続刊なしなので含めない）
    if (p.date === 'unset' && (r.nextDate || hasNoSequel(r.work.status))) return false;
    if (p.status && r.work.status !== p.status) return false;
    return true;
  });
}

const collator = new Intl.Collator('ja', { numeric: true });

/** 空欄は、昇順・降順のどちらでも末尾に置く */
function compareText(a: string, b: string, dir: Dir): number {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  const c = collator.compare(a, b);
  return dir === 'asc' ? c : -c;
}

export function sortRows(rows: readonly WorkRow[], sort: SortKey, dir: Dir): WorkRow[] {
  const sign = dir === 'asc' ? 1 : -1;
  const byTitle = (a: WorkRow, b: WorkRow) => collator.compare(a.titleKey, b.titleKey);
  const cmp = (a: WorkRow, b: WorkRow): number => {
    switch (sort) {
      case 'title': return sign * byTitle(a, b);
      case 'author': return compareText(norm(a.work.author), norm(b.work.author), dir) || byTitle(a, b);
      case 'publisher': return compareText(norm(a.work.publisher), norm(b.work.publisher), dir) || byTitle(a, b);
      case 'owned': return sign * (a.owned - b.owned) || byTitle(a, b);
      case 'release': {
        if (a.group !== b.group) return sign * (a.group - b.group);
        if (a.group === 1) return sign * (a.nextDate! < b.nextDate! ? -1 : a.nextDate! > b.nextDate! ? 1 : 0) || byTitle(a, b);
        return byTitle(a, b);
      }
    }
  };
  return [...rows].sort(cmp);
}

export function totalPages(count: number, perPage: number): number {
  return Math.max(1, Math.ceil(count / perPage));
}

/** 現在のページを中心に、最大5件のページ番号 */
export function pageNumbers(current: number, last: number, span = 5): number[] {
  const size = Math.min(span, last);
  const start = Math.max(1, Math.min(current - Math.floor(size / 2), last - size + 1));
  return Array.from({ length: size }, (_, i) => start + i);
}
