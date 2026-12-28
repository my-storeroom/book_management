import { useEffect, useMemo, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { DebouncedInput } from '../components/DebouncedInput';
import { Pagination } from '../components/Pagination';
import { OwnedCount } from '../components/OwnedCount';
import { toDateString } from '../domain/date';
import { nextReleaseText } from '../domain/status';
import { compileSearch } from '../domain/searchExpr';
import { WORK_STATUSES } from '../domain/types';
import {
  buildRows, filterRows, parseParams, sortRows, toSearchParams, totalPages,
  type ListParams, type SortKey, type WorkRow,
} from '../domain/worksView';
import { usePerPage } from '../hooks/usePerPage';
import { useScrollRestore } from '../hooks/useScrollRestore';
import { useDataStore } from '../state/dataStore';
import { loadListSearch, saveListSearch } from '../state/listLocation';

const SORT_LABELS: Record<SortKey, string> = {
  title: '作品タイトル（五十音）', release: '発売予定日', author: '作者', publisher: '出版社', owned: '所有冊数',
};

const dash = (v: string | null) => v || '-';

export function WorksPage() {
  const [sp, setSp] = useSearchParams();
  const navigate = useNavigate();
  const phase = useDataStore((s) => s.phase);
  const snapshot = useDataStore((s) => s.snapshot);
  const perPage = usePerPage();

  const params = useMemo(() => parseParams(sp), [sp]);
  const today = toDateString(new Date());
  const rows = useMemo(() => buildRows(snapshot, today), [snapshot, today]);
  const filtered = useMemo(
    () => sortRows(filterRows(rows, params), params.sort, params.dir),
    [rows, params],
  );

  const ownedSum = useMemo(() => filtered.reduce((n, r) => n + r.ownedAll, 0), [filtered]);
  const last = totalPages(filtered.length, perPage);
  const page = Math.min(params.page, last);
  const pageRows = filtered.slice((page - 1) * perPage, page * perPage);

  // 条件を変えたら先頭ページに戻す。ページ移動は履歴に残し（戻る・進むに対応）、条件の変更は残さない
  const update = (patch: Partial<ListParams>) => {
    const next = { ...params, ...patch, page: patch.page ?? 1 };
    setSp(toSearchParams(next), { replace: patch.page === undefined });
  };

  const searchValid = useMemo(() => compileSearch(params.q).valid, [params.q]);

  // 作品一覧を、条件なしで開いたとき（メニューや初期画面から）は、前に使った条件を戻す（ブラウザを閉じるまで覚えている）
  const conditionsRestored = useRef(false);
  useEffect(() => {
    if (conditionsRestored.current) return;
    conditionsRestored.current = true;
    const saved = loadListSearch();
    if (sp.toString() === '' && saved) setSp(new URLSearchParams(saved), { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ページを移動したときは先頭に戻す。ただし、最初の表示では、前回のスクロール位置を復元する
  const firstPage = useRef(true);
  useEffect(() => {
    if (firstPage.current) { firstPage.current = false; return; }
    window.scrollTo(0, 0);
  }, [page]);
  useScrollRestore(`works${sp.toString()}`, phase === 'ready');
  useEffect(() => { saveListSearch(sp.toString() ? `?${sp.toString()}` : ''); }, [sp]);

  const isDefault = toSearchParams({ ...params, page: 1 }).toString() === '';
  const hasFilter = params.own || params.date || params.status;
  const open = (id: string) => navigate(`/works/${id}`);

  if (phase !== 'ready') {
    return (
      <div>
        <h1 className="page-title">作品一覧</h1>
        <p className="panel-text">{phase === 'loading' ? '読み込み中…' : '保存先に接続すると、作品が表示されます。'}</p>
        {phase !== 'loading' && <Link to="/settings">設定へ</Link>}
      </div>
    );
  }

  return (
    <div>
      <h1 className="page-title">作品一覧</h1>

      <div className="list-controls">
        <DebouncedInput
          type="search"
          className="search-input"
          placeholder="作品タイトル・作者・出版社で検索"
          aria-label="検索"
          value={params.q}
          onCommit={(v) => update({ q: v })}
        />
        {!searchValid && (
          <p className="panel-error search-note">検索式を読み取れませんでした（括弧の対応など）。語を、すべて含む検索として探しています。</p>
        )}
        <details className="control-details" open={Boolean(hasFilter) || Boolean(params.ex || params.memo || params.xmemo) || params.sort !== 'title' || params.dir !== 'asc'}>
          <summary>並び替え・絞り込み</summary>
          <div className="control-grid">
            <label className="field">
              <span>除外する語（タイトル・作者・出版社など）</span>
              <DebouncedInput type="search" value={params.ex} onCommit={(v) => update({ ex: v })} />
            </label>
            <label className="field">
              <span>メモに含む語（作品メモ・発売情報メモ）</span>
              <DebouncedInput type="search" value={params.memo} onCommit={(v) => update({ memo: v })} />
            </label>
            <label className="field">
              <span>メモに含まれない語（除外）</span>
              <DebouncedInput type="search" value={params.xmemo} onCommit={(v) => update({ xmemo: v })} />
            </label>
            <label className="field">
              <span>並び替え</span>
              <select value={params.sort} onChange={(e) => update({ sort: e.target.value as SortKey })}>
                {(Object.keys(SORT_LABELS) as SortKey[]).map((k) => <option key={k} value={k}>{SORT_LABELS[k]}</option>)}
              </select>
            </label>
            <label className="field">
              <span>順序</span>
              <select value={params.dir} onChange={(e) => update({ dir: e.target.value === 'desc' ? 'desc' : 'asc' })}>
                <option value="asc">昇順</option>
                <option value="desc">降順</option>
              </select>
            </label>
            <label className="field">
              <span>所有</span>
              <select value={params.own} onChange={(e) => update({ own: e.target.value as ListParams['own'] })}>
                <option value="">指定なし</option>
                <option value="unowned">未所有の書籍がある作品</option>
                <option value="owned">所有している書籍がある作品</option>
              </select>
            </label>
            <label className="field">
              <span>発売予定日</span>
              <select value={params.date} onChange={(e) => update({ date: e.target.value as ListParams['date'] })}>
                <option value="">指定なし</option>
                <option value="set">決まっている</option>
                <option value="unset">未定</option>
              </select>
            </label>
            <label className="field">
              <span>ステータス</span>
              <select value={params.status} onChange={(e) => update({ status: e.target.value as ListParams['status'] })}>
                <option value="">指定なし</option>
                {WORK_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
          </div>
        </details>
        <div className="list-meta">
          <span>{filtered.length}件（所持 {ownedSum}冊）</span>
          {!isDefault && (
            <button type="button" className="link-button" onClick={() => setSp(new URLSearchParams(), { replace: true })}>
              初期状態に戻す
            </button>
          )}
        </div>
      </div>

      {filtered.length === 0 && (
        <p className="panel-text">{rows.length === 0 ? 'まだ作品がありません。「登録」から本を追加してください。' : '条件に合う作品がありません。'}</p>
      )}

      {/* スマートフォン：カード */}
      <ul className="work-cards">
        {pageRows.map((r) => <WorkCard key={r.work.id} row={r} />)}
      </ul>

      {/* PC：表 */}
      {pageRows.length > 0 && (
        <table className="work-table">
          <thead>
            <tr>
              <th>作品タイトル</th><th>ステータス</th><th>次回発売予定日</th><th>冊数</th><th>作者</th><th>出版社</th>
            </tr>
          </thead>
          <tbody>
            {pageRows.map((r) => (
              <tr key={r.work.id} onClick={() => open(r.work.id)}>
                <td className="cell-title"><Link to={`/works/${r.work.id}`} onClick={(e) => e.stopPropagation()}>{r.work.title}</Link></td>
                <td>{r.work.status}</td>
                <td>{nextReleaseText(r.work)}</td>
                <td><OwnedCount owned={r.owned} total={r.total} /></td>
                <td className="cell-sub">{dash(r.work.author)}</td>
                <td className="cell-sub">{dash(r.work.publisher)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <Pagination page={page} last={last} onChange={(n) => update({ page: n })} />
    </div>
  );
}

function WorkCard({ row }: { row: WorkRow }) {
  const { work } = row;
  return (
    <li>
      <Link to={`/works/${work.id}`} className="work-card">
        <div className="work-card-main">
          <span className="work-card-title">{work.title}</span>
          <span className="work-card-line">{work.status}　{nextReleaseText(work)}</span>
          <span className="work-card-sub">{[work.author, work.publisher].filter(Boolean).join(' ／ ') || '-'}</span>
        </div>
        <OwnedCount owned={row.owned} total={row.total} />
      </Link>
    </li>
  );
}

