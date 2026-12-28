import { create } from 'zustand';
import { toDateString, formatDateJa } from '../domain/date';
import { checkTargets, findNewReleases, pickCheckBatch, type NewReleaseCandidate } from '../domain/newReleases';
import type { Book, Work } from '../domain/types';
import { extractVolumeNumber } from '../domain/volume';
import { fetchSeriesFromNdl, SeriesSearchError } from '../services/seriesSearch';
import { useDataStore } from './dataStore';
import { deliverNotice } from './notifications';

export const NEW_RELEASE_CHECK_KEY = 'newReleaseCheck';
export const AUTO_ADD_KEY = 'autoAddNewReleases';

const K_CHECKED = 'bm.nr.checked';
const K_CANDIDATES = 'bm.nr.candidates';
const K_DISMISSED = 'bm.nr.dismissed';
const K_NOTIFIED = 'bm.nr.notified';
const K_LAST_RUN = 'bm.nr.lastRun';
const K_RESULTS = 'bm.nr.results';

const AUTO_LIMIT = 8; // アプリを開いたときの自動の確認：1回に確認する作品の数
const MANUAL_LIMIT = 30; // 手動の確認
const REQUEST_GAP_MS = 1500; // 国会図書館のアクセス制限（429）を避けるため、間隔を空ける
const CHECK_FETCH = { count: 100, timeoutMs: 30000 }; // 新刊の確認は、件数を減らして、時間切れを長めにする
const MAX_CONSECUTIVE_FAILURES = 3; // 通信が不安定なときに、延々と待たないように、続けて3作品で失敗したら止める

/** 作品ごとの、最後の確認の結果（設定画面に出す） */
export type CheckStatus = 'none' | 'found' | 'timeout' | 'network' | 'rate' | 'parse';
export interface CheckResult {
  at: string;
  status: CheckStatus;
  found: number;
}

function read<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback; } catch { return fallback; }
}
function write(key: string, value: unknown): void {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* 無視 */ }
}

/** 設定（スプレッドシートの「設定」シート）のON／OFF。なければ初期値 */
export function settingOn(key: string, initial: boolean): boolean {
  const v = useDataStore.getState().snapshot.settings.find((s) => s.key === key)?.value;
  return v === undefined ? initial : v === 'ON';
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function describe(c: NewReleaseCandidate): string {
  const when = c.releaseDate && c.releaseDate >= toDateString(new Date())
    ? `${formatDateJa(c.releaseDate)}${c.dateIsApprox ? '（月のみ分かっています）' : ''}`
    : c.issuedText ? `刊行 ${c.issuedText}` : '';
  return `${c.workTitle}　${c.volumeLabel ?? c.title}${when ? `：${when}` : ''}`;
}

/** 新刊を、未所有の書籍として追加し、作品の次回発売予定日・巻数を自動で入力する。追加した冊数を返す */
function addToLibrary(list: readonly NewReleaseCandidate[]): number {
  const data = useDataStore.getState();
  const today = toDateString(new Date());
  const now = new Date().toISOString();
  const have = new Set(data.snapshot.books.filter((b) => b.isbn).map((b) => b.isbn as string));
  const books: Book[] = [];
  const works = new Map<string, Work>();

  for (const c of list) {
    const base = works.get(c.workId) ?? data.snapshot.works.find((w) => w.id === c.workId && !w.deletedAt && !w.mergedInto);
    if (!base || have.has(c.isbn)) continue;
    have.add(c.isbn);
    books.push({
      id: crypto.randomUUID(), workId: c.workId, title: c.title, volumeLabel: c.volumeLabel,
      volumeNumber: extractVolumeNumber(c.volumeLabel), manualOrder: null, isbn: c.isbn, releaseDate: c.releaseDate,
      prevReleaseDate: null, ownState: '未所有', note: null, coverUrl: null, createdAt: now, updatedAt: now, version: 1, deletedAt: null,
    });
    // 自動入力：発売日が今日以降で、いまの次回発売予定日より早い（または未入力・過去の）ときに、次回発売予定を更新する
    const future = c.releaseDate !== null && c.releaseDate >= today;
    const better = !base.nextReleaseDate || base.nextReleaseDate < today || (c.releaseDate !== null && c.releaseDate < base.nextReleaseDate);
    works.set(c.workId, future && better
      ? { ...base, nextReleaseDate: c.releaseDate, nextReleaseVolume: c.volumeLabel ?? base.nextReleaseVolume, releaseCheckedOn: today }
      : base);
  }

  if (books.length) data.edit('books', books);
  const changed = [...works.values()].filter((w) => w !== data.snapshot.works.find((x) => x.id === w.id));
  if (changed.length) data.edit('works', changed);
  return books.length;
}

interface NewReleaseState {
  candidates: NewReleaseCandidate[];
  lastRun: string | null;
  running: boolean;
  progress: { done: number; total: number } | null;
  message: string | null;
  /** 作品ごとの、最後の確認の結果 */
  results: Record<string, CheckResult>;

  /** onlyIds を指定すると、その作品だけを（間隔にかかわらず）確認する */
  run(manual: boolean, onlyIds?: readonly string[]): Promise<void>;
  add(isbn: string): void;
  addAll(): void;
  dismiss(isbn: string): void;
}

export const useNewReleases = create<NewReleaseState>()((set, get) => {
  const saveCandidates = (candidates: NewReleaseCandidate[]) => {
    write(K_CANDIDATES, candidates);
    set({ candidates });
  };

  return {
    candidates: read<NewReleaseCandidate[]>(K_CANDIDATES, []),
    lastRun: read<string | null>(K_LAST_RUN, null),
    running: false,
    progress: null,
    message: null,
    results: read<Record<string, CheckResult>>(K_RESULTS, {}),

    async run(manual, onlyIds) {
      const data = useDataStore.getState();
      if (data.phase !== 'ready' || data.recovery || get().running) return;
      // 自動の確認は、設定がONで、このアプリを見ていて、通信できるときだけ
      if (!manual && (!settingOn(NEW_RELEASE_CHECK_KEY, true) || document.hidden || !navigator.onLine)) return;

      const now = new Date();
      const today = toDateString(now);
      const checked = read<Record<string, string>>(K_CHECKED, {});
      const results = { ...get().results };
      const attempted = Object.fromEntries(Object.entries(results).map(([id, r]) => [id, r.at]));
      const targets = checkTargets(data.snapshot).filter((w) => !onlyIds || onlyIds.includes(w.id));
      const batch = pickCheckBatch(targets, checked, now, onlyIds ? targets.length : manual ? MANUAL_LIMIT : AUTO_LIMIT, manual, attempted);
      if (batch.length === 0) {
        if (manual) set({ message: onlyIds ? '確認する作品が選ばれていません。' : '確認する作品がありません（継続中・休載・休刊・不明の作品が対象です）。' });
        return;
      }

      set({ running: true, message: null, progress: { done: 0, total: batch.length } });
      const found: NewReleaseCandidate[] = [];
      let okCount = 0;
      let failed = 0;
      let consecutive = 0;
      let stopped: string | null = null;

      const record = (id: string, status: CheckStatus, count: number) => {
        results[id] = { at: new Date().toISOString(), status, found: count };
        write(K_RESULTS, results);
        set({ results: { ...results } });
      };

      for (let i = 0; i < batch.length; i++) {
        const work = batch[i];
        try {
          const { items } = await fetchSeriesFromNdl(work.title, CHECK_FETCH);
          checked[work.id] = new Date().toISOString();
          write(K_CHECKED, checked);
          const list = findNewReleases(work, items, useDataStore.getState().snapshot, today, new Date().toISOString());
          found.push(...list);
          record(work.id, list.length > 0 ? 'found' : 'none', list.length);
          okCount += 1;
          consecutive = 0;
        } catch (e) {
          const code = e instanceof SeriesSearchError ? e.code : 'network';
          record(work.id, code, 0);
          failed += 1;
          consecutive += 1;
          // アクセス制限（429）は、そこで止める。時間切れ・通信エラーは、その作品だけ飛ばして続ける
          if (code === 'rate') { stopped = 'アクセスが集中しているため、途中で止めました'; break; }
          if (consecutive >= MAX_CONSECUTIVE_FAILURES) { stopped = '続けて失敗したため、途中で止めました'; break; }
        }
        set({ progress: { done: i + 1, total: batch.length } });
        if (i < batch.length - 1) await sleep(REQUEST_GAP_MS);
      }

      const dismissed = new Set(read<string[]>(K_DISMISSED, []));
      const listed = new Set(get().candidates.map((c) => c.isbn));
      const fresh = found.filter((c, i) => !dismissed.has(c.isbn) && !listed.has(c.isbn) && found.findIndex((x) => x.isbn === c.isbn) === i);

      let summary = `${okCount}作品を確認しました。`;
      if (failed > 0) summary += `（${failed}作品は、確認できませんでした）`;
      if (fresh.length > 0) {
        if (settingOn(AUTO_ADD_KEY, false)) {
          const n = addToLibrary(fresh);
          summary += `新刊 ${n}冊を、未所有として追加しました。`;
          void deliverNotice('新刊を追加しました', fresh.map(describe));
        } else {
          saveCandidates([...get().candidates, ...fresh]);
          summary += `新刊の候補が ${fresh.length}件、見つかりました。`;
          const notified = new Set(read<string[]>(K_NOTIFIED, []));
          const lines = fresh.filter((c) => !notified.has(c.isbn));
          if (lines.length) {
            write(K_NOTIFIED, [...notified, ...lines.map((c) => c.isbn)]);
            void deliverNotice('新刊情報', lines.map(describe));
          }
        }
      } else if (okCount > 0) {
        summary += '新しい本は、見つかりませんでした。';
      }
      if (stopped) summary += `${stopped}。`;

      write(K_LAST_RUN, new Date().toISOString());
      set({ running: false, progress: null, lastRun: new Date().toISOString(), message: summary });
    },

    add(isbn) {
      const c = get().candidates.find((x) => x.isbn === isbn);
      if (!c) return;
      addToLibrary([c]);
      saveCandidates(get().candidates.filter((x) => x.isbn !== isbn));
    },

    addAll() {
      const list = get().candidates;
      addToLibrary(list);
      saveCandidates([]);
    },

    dismiss(isbn) {
      write(K_DISMISSED, [...new Set([...read<string[]>(K_DISMISSED, []), isbn])]);
      saveCandidates(get().candidates.filter((x) => x.isbn !== isbn));
    },
  };
});

let autoRan = false;

/** アプリを開いたときの、自動の新刊チェック（1回の起動で1度だけ） */
export function runAutoNewReleaseCheck(): void {
  if (autoRan) return;
  autoRan = true;
  void useNewReleases.getState().run(false);
}
