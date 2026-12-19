import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DuplicateChoices } from '../components/DuplicateChoices';
import { sortBooks } from '../domain/bookSort';
import {
  defaultMergeFields, findDuplicates, mergeMovingBooks, planMerge, type DupChoice, type MergeFields,
} from '../domain/operations';
import { normalizeTitle, toHiragana } from '../domain/titleMatch';
import { WORK_STATUSES, type WorkStatus } from '../domain/types';
import { useDataStore } from '../state/dataStore';
import { useNoticeStore } from '../state/notice';
import { commitOperation } from '../state/operations';

const norm = (s: string) => toHiragana(normalizeTitle(s));
const nul = (s: string) => s.trim() || null;

/** この作品（統合先）に、ほかの作品や書籍を統合する（7-5） */
export function MergePage() {
  const { workId } = useParams();
  const navigate = useNavigate();
  const phase = useDataStore((s) => s.phase);
  const snapshot = useDataStore((s) => s.snapshot);
  const show = useNoticeStore((s) => s.show);

  const [q, setQ] = useState('');
  const [selWorks, setSelWorks] = useState<Set<string>>(new Set());
  const [selBooks, setSelBooks] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [edited, setEdited] = useState<MergeFields | null>(null);
  const [decisions, setDecisions] = useState<Record<string, DupChoice | undefined>>({});
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const target = snapshot.works.find((w) => w.id === workId && !w.deletedAt && !w.mergedInto);
  const others = useMemo(() => {
    const key = norm(q);
    return snapshot.works
      .filter((w) => w.id !== workId && !w.deletedAt && !w.mergedInto)
      .filter((w) => !key || norm(`${w.title}${w.titleKana ?? ''}${w.aliases ?? ''}${w.author ?? ''}`).includes(key))
      .sort((a, b) => (a.titleKana ?? a.title).localeCompare(b.titleKana ?? b.title, 'ja'))
      .slice(0, 100);
  }, [snapshot.works, workId, q]);

  if (phase !== 'ready' || !target) {
    return (
      <div>
        <h1 className="page-title">作品の統合</h1>
        <p className="panel-text">{phase !== 'ready' ? '保存先に接続すると、操作できます。' : '作品が見つかりません。'}</p>
        <Link to="/works">作品一覧へ</Link>
      </div>
    );
  }

  const sources = snapshot.works.filter((w) => selWorks.has(w.id));
  const activeBooksOf = (id: string) => snapshot.books.filter((b) => b.workId === id && !b.deletedAt);
  // 作品ごと選んだ作品の書籍は個別の選択に含めない
  const looseBookIds = [...selBooks].filter((id) => {
    const b = snapshot.books.find((x) => x.id === id);
    return b && !selWorks.has(b.workId);
  });

  const moving = mergeMovingBooks(snapshot, [...selWorks], looseBookIds, target.id);
  const dups = findDuplicates(snapshot, moving.filter((b) => !b.deletedAt), target.id);
  const undecided = dups.filter((d) => !decisions[d.book.id]).length;
  const hasSelection = sources.length > 0 || looseBookIds.length > 0;

  const defaults = defaultMergeFields(target, sources);
  const fields = edited ?? defaults;
  const setField = <K extends keyof MergeFields>(k: K, v: MergeFields[K]) => setEdited({ ...fields, [k]: v });
  const allSingle = sources.length > 0 && [target, ...sources].every((w) => activeBooksOf(w.id).length <= 1);

  const toggleWork = (id: string) => {
    setSelWorks((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });
    setDecisions({});
  };
  const toggleBook = (id: string) => {
    setSelBooks((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });
    setDecisions({});
  };
  const toggleOpen = (id: string) =>
    setOpen((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const run = () => {
    try {
      const plan = planMerge(snapshot, {
        targetId: target.id, sourceWorkIds: [...selWorks], bookIds: looseBookIds, fields, decisions,
      }, new Date().toISOString());
      const id = commitOperation(plan);
      show(`${plan.summary}しました。`, id);
      navigate(`/works/${target.id}`);
    } catch (e) {
      setConfirm(false);
      setError(e instanceof Error ? e.message : '統合できませんでした。');
    }
  };

  return (
    <div>
      <p className="back-link"><Link to={`/works/${target.id}`}>← 作品詳細に戻る</Link></p>
      <h1 className="page-title">作品の統合</h1>
      <p className="panel-text">統合先：<strong>{target.title}</strong>。この作品に統合する作品、または書籍を選んでください。</p>

      <section className="panel">
        <h2 className="panel-title">統合する作品・書籍を選ぶ</h2>
        <input type="search" placeholder="作品名・作者で検索" aria-label="検索" value={q} onChange={(e) => setQ(e.target.value)} />
        <ul className="merge-list">
          {others.map((w) => {
            const books = sortBooks(activeBooksOf(w.id), 'volume');
            const whole = selWorks.has(w.id);
            const opened = open.has(w.id);
            return (
              <li key={w.id} className="merge-item">
                <div className="merge-head">
                  <label className="check-row">
                    <input type="checkbox" checked={whole} onChange={() => toggleWork(w.id)} />
                    <span>{w.title}<span className="series-meta">書籍 {books.length}冊</span></span>
                  </label>
                  <button type="button" className="link-button" aria-expanded={opened} onClick={() => toggleOpen(w.id)}>
                    {opened ? '書籍を閉じる' : '書籍を選ぶ'}
                  </button>
                </div>
                {opened && (
                  <ul className="merge-books">
                    {books.length === 0 && <li className="panel-text">書籍がありません。</li>}
                    {books.map((b) => (
                      <li key={b.id}>
                        <label className="check-row">
                          <input type="checkbox" checked={whole || selBooks.has(b.id)} disabled={whole} onChange={() => toggleBook(b.id)} />
                          <span>{b.title}<span className="series-meta">巻数・巻名：{b.volumeLabel ?? '-'}</span></span>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
        {others.length === 0 && <p className="panel-text">該当する作品がありません。</p>}
      </section>

      {hasSelection && (
        <>
          <p className="panel-text">
            選択中：作品 {sources.length}件、書籍 {moving.length}冊を、「{target.title}」へ移します。
          </p>

          {sources.length > 0 && (
            <section className="panel">
              <h2 className="panel-title">統合後の作品情報</h2>
              {allSingle && <p className="panel-text">すべて単巻の作品です。統合後のタイトルを、新しく入力できます。</p>}
              <p className="panel-text">初期値は、統合先の情報をもとにしています。自由に直せます。</p>
              <label className="field"><span>作品タイトル（必須）</span>
                <input value={fields.title} onChange={(e) => setField('title', e.target.value)} /></label>
              <label className="field"><span>ふりがな</span>
                <input value={fields.titleKana ?? ''} onChange={(e) => setField('titleKana', nul(e.target.value))} /></label>
              <div className="field-row">
                <label className="field"><span>作者</span>
                  <input value={fields.author ?? ''} onChange={(e) => setField('author', nul(e.target.value))} /></label>
                <label className="field"><span>出版社</span>
                  <input value={fields.publisher ?? ''} onChange={(e) => setField('publisher', nul(e.target.value))} /></label>
              </div>
              <label className="field"><span>ステータス</span>
                <select value={fields.status} onChange={(e) => setField('status', e.target.value as WorkStatus)}>
                  {WORK_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select></label>
              <label className="field"><span>別名・検索キーワード（| で区切る）</span>
                <input value={fields.aliases ?? ''} onChange={(e) => setField('aliases', nul(e.target.value))} /></label>
              <div className="field-row">
                <label className="field"><span>次回発売予定日（日付が遠い方が初期値）</span>
                  <input type="date" value={fields.nextReleaseDate ?? ''} onChange={(e) => setField('nextReleaseDate', e.target.value || null)} /></label>
                <label className="field"><span>次回発売予定の巻数・巻名</span>
                  <input value={fields.nextReleaseVolume ?? ''} onChange={(e) => setField('nextReleaseVolume', nul(e.target.value))} /></label>
              </div>
              <label className="field"><span>発売情報メモ</span>
                <textarea rows={3} value={fields.releaseNote ?? ''} onChange={(e) => setField('releaseNote', nul(e.target.value))} /></label>
              <label className="field"><span>作品メモ（統合先・統合元の内容を --- で区切って結合）</span>
                <textarea rows={4} value={fields.note ?? ''} onChange={(e) => setField('note', nul(e.target.value))} /></label>
              {edited && <button type="button" className="link-button" onClick={() => setEdited(null)}>初期値に戻す</button>}
            </section>
          )}

          <DuplicateChoices dups={dups} decisions={decisions} onChange={(id, c) => setDecisions((d) => ({ ...d, [id]: c }))} />
          {error && <p className="panel-error">{error}</p>}

          <div className="button-row">
            <button type="button" disabled={undecided > 0 || !fields.title.trim()} onClick={() => setConfirm(true)}>統合する</button>
          </div>
          {undecided > 0 && <p className="panel-text">同じISBNの書籍の扱いを、すべて選んでください。</p>}
        </>
      )}

      {confirm && (
        <ConfirmDialog
          title="統合しますか？"
          confirmLabel="統合する"
          message={
            <>
              <p>「{target.title}」に、作品 {sources.length}件、書籍 {moving.length}冊を統合します。</p>
              {sources.length > 0 && <p>統合元の作品は、一覧から見えなくなります。</p>}
              <p>この操作は、設定の「操作履歴」から取り消せます（直近20件まで）。</p>
            </>
          }
          onConfirm={run}
          onCancel={() => setConfirm(false)}
        />
      )}
    </div>
  );
}
