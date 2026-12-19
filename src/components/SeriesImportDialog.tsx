import { useEffect, useState } from 'react';
import { buildCandidatesWithStats, candidatesToBooks, type CandidateStats, type SeriesCandidate } from '../domain/series';
import type { Work } from '../domain/types';
import { fetchSeriesFromNdl, SeriesSearchError } from '../services/seriesSearch';
import { useDataStore } from '../state/dataStore';

type State =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; candidates: SeriesCandidate[]; truncated: boolean; stats: CandidateStats };

/** 国立国会図書館サーチからシリーズの刊行情報を取り、未所有の本として追加する */
export function SeriesImportDialog({ work, onClose }: { work: Work; onClose: () => void }) {
  const edit = useDataStore((s) => s.edit);
  const [state, setState] = useState<State>({ status: 'loading' });
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading' });
    (async () => {
      try {
        const { items, truncated } = await fetchSeriesFromNdl(work.title);
        if (cancelled) return;
        const snapshot = useDataStore.getState().snapshot;
        const existing = new Set(snapshot.books.filter((b) => !b.deletedAt && b.isbn).map((b) => b.isbn as string));
        const activeWorks = snapshot.works.filter((w) => !w.deletedAt && !w.mergedInto);
        const { candidates, stats } = buildCandidatesWithStats(items, work, activeWorks, existing);
        setChecked(new Set(candidates.filter((c) => c.selected).map((c) => c.isbn)));
        setState({ status: 'ready', candidates, truncated, stats });
      } catch (e) {
        if (cancelled) return;
        setState({ status: 'error', message: e instanceof SeriesSearchError ? e.message : '刊行情報を取得できませんでした。' });
      }
    })();
    return () => { cancelled = true; };
  }, [work, attempt]);

  const toggle = (isbn: string) =>
    setChecked((cur) => {
      const next = new Set(cur);
      if (next.has(isbn)) next.delete(isbn); else next.add(isbn);
      return next;
    });

  const add = () => {
    if (state.status !== 'ready') return;
    const picked = state.candidates.filter((c) => checked.has(c.isbn));
    if (picked.length === 0) return;
    edit('books', candidatesToBooks(picked, work.id, new Date().toISOString(), () => crypto.randomUUID()));
    onClose();
  };

  return (
    <div className="dialog-backdrop">
      <div className="dialog dialog-wide" role="dialog" aria-modal="true" aria-labelledby="series-title">
        <h2 id="series-title" className="dialog-title">刊行情報から未所有の本を追加</h2>
        <p className="panel-text">「{work.title}」の刊行情報を、国立国会図書館サーチから取得します。追加した本は「未所有」になり、バーコードを読み取ると所有に変わります。</p>

        {state.status === 'loading' && <p className="panel-text">取得中…</p>}
        {state.status === 'error' && (
          <>
            <p className="panel-error">{state.message}</p>
            <div className="button-row">
              <button type="button" onClick={() => setAttempt((n) => n + 1)}>もう一度取得する</button>
              <button type="button" className="secondary" onClick={onClose}>閉じる</button>
            </div>
          </>
        )}

        {state.status === 'ready' && (
          <>
            {state.candidates.length === 0 ? (
              <>
                <p className="panel-text">追加できる本が見つかりませんでした（登録済みの本は除きます）。</p>
                <p className="item-sources">
                  取得 {state.stats.total}件（ISBNなし {state.stats.noIsbn}件、登録済み {state.stats.registered}件、別のタイトル {state.stats.otherTitle}件を除外）
                </p>
              </>
            ) : (
              <>
                <div className="button-row">
                  <button type="button" className="secondary" onClick={() => setChecked(new Set(state.candidates.map((c) => c.isbn)))}>すべて選ぶ</button>
                  <button type="button" className="secondary" onClick={() => setChecked(new Set())}>すべて外す</button>
                </div>
                <ul className="series-list">
                  {state.candidates.map((c) => (
                    <li key={c.isbn}>
                      <label className="check-row">
                        <input type="checkbox" checked={checked.has(c.isbn)} onChange={() => toggle(c.isbn)} />
                        <span>
                          <strong>{c.title}</strong>
                          <span className="series-meta">
                            巻数・巻名：{c.volumeLabel ?? '-'}　{c.publisher ? `${c.publisher}　` : ''}{c.issuedText ? `刊行 ${c.issuedText}${c.dateIsApprox ? '（1日として登録）' : ''}` : ''}
                            {c.note === 'duplicate' && '　※同じ巻が複数あります（別の版・重版の可能性）'}
                            {c.note === 'other' && '　※通常の巻ではない可能性があります'}
                          </span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {state.stats.duplicates > 0 && (
              <p className="panel-text">同じ巻が複数ある{state.stats.duplicates}件は、刊行年月が古い版だけを選び、ほかは未選択にしています。刊行年月は版ごとの日付なので、初版の発売日とは違うことがあります。</p>
            )}
            {state.truncated && <p className="panel-text">件数が多いため、一部のみ取得しています。</p>}
            <div className="button-row">
              <button type="button" disabled={checked.size === 0} onClick={add}>選んだ{checked.size}冊を未所有として追加</button>
              <button type="button" className="secondary" onClick={onClose}>キャンセル</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
