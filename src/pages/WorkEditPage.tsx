import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { WebSearchDialog } from '../components/WebSearchDialog';
import { toDateString } from '../domain/date';
import { WORK_STATUSES, type Work, type WorkStatus } from '../domain/types';
import { useDataStore } from '../state/dataStore';
import { loadListSearch } from '../state/listLocation';

interface Draft {
  id: string;
  title: string;
  titleKana: string;
  author: string;
  publisher: string;
  status: WorkStatus;
  aliases: string;
  nextReleaseDate: string;
  nextReleaseVolume: string;
  releaseNote: string;
  note: string;
}

const toDraft = (w: Work): Draft => ({
  id: w.id, title: w.title, titleKana: w.titleKana ?? '', author: w.author ?? '', publisher: w.publisher ?? '',
  status: w.status, aliases: w.aliases ?? '', nextReleaseDate: w.nextReleaseDate ?? '',
  nextReleaseVolume: w.nextReleaseVolume ?? '', releaseNote: w.releaseNote ?? '', note: w.note ?? '',
});

const nul = (s: string) => s.trim() || null;

/** 入力内容を作品に反映した結果を返す。変更がなければ null（保存処理を省略する） */
function applyDraft(cur: Work, d: Draft): Work | null {
  const next: Work = {
    ...cur,
    title: d.title.trim() || cur.title, // 作品タイトルは空にできない
    titleKana: nul(d.titleKana), author: nul(d.author), publisher: nul(d.publisher), status: d.status,
    aliases: nul(d.aliases), nextReleaseDate: d.nextReleaseDate || null,
    nextReleaseVolume: nul(d.nextReleaseVolume), releaseNote: nul(d.releaseNote), note: nul(d.note),
  };
  const keys = Object.keys(next) as (keyof Work)[];
  if (!keys.some((k) => next[k] !== cur[k])) return null;
  const releaseChanged =
    next.nextReleaseDate !== cur.nextReleaseDate ||
    next.nextReleaseVolume !== cur.nextReleaseVolume ||
    next.releaseNote !== cur.releaseNote;
  return releaseChanged ? { ...next, releaseCheckedOn: toDateString(new Date()) } : next;
}

/**
 * 作品情報の編集。保存ボタンはなく、入力欄を離れたとき・画面を移動するときに、
 * 変更があれば自動で保存する（7-4）。
 */
export function WorkEditPage() {
  const { workId } = useParams();
  const phase = useDataStore((s) => s.phase);
  const work = useDataStore((s) => s.snapshot.works.find((w) => w.id === workId && !w.deletedAt && !w.mergedInto));
  const [draft, setDraft] = useState<Draft | null>(null);
  const [webSearch, setWebSearch] = useState(false);
  const draftRef = useRef<Draft | null>(null);

  useEffect(() => {
    if (work && draftRef.current === null) {
      draftRef.current = toDraft(work);
      setDraft(draftRef.current);
    }
  }, [work]);

  const commit = useCallback(() => {
    const d = draftRef.current;
    if (!d) return;
    const state = useDataStore.getState();
    const cur = state.snapshot.works.find((w) => w.id === d.id);
    if (!cur) return;
    const next = applyDraft(cur, d);
    if (next) state.edit('works', [next]);
  }, []);

  useEffect(() => () => commit(), [commit]); // 画面を移動するとき

  const setField = <K extends keyof Draft>(key: K, value: Draft[K], commitNow = false) => {
    if (!draftRef.current) return;
    draftRef.current = { ...draftRef.current, [key]: value };
    setDraft(draftRef.current);
    if (commitNow) commit();
  };

  if (phase !== 'ready') {
    return (
      <div>
        <h1 className="page-title">作品情報の編集</h1>
        <p className="panel-text">保存先に接続すると、編集できます。</p>
        <Link to="/settings">設定へ</Link>
      </div>
    );
  }
  if (!work || !draft) {
    return (
      <div>
        <h1 className="page-title">作品が見つかりません</h1>
        <Link to={{ pathname: '/works', search: loadListSearch() }}>作品一覧へ戻る</Link>
      </div>
    );
  }

  const text = (key: 'title' | 'titleKana' | 'author' | 'publisher' | 'aliases' | 'nextReleaseVolume' | 'releaseNote' | 'note') => ({
    value: draft[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setField(key, e.target.value),
    onBlur: commit,
  });

  return (
    <div>
      <p className="back-link"><Link to={`/works/${work.id}`}>← 作品詳細に戻る</Link></p>
      <h1 className="page-title">作品情報の編集</h1>
      <p className="panel-text">入力は自動で保存されます。</p>

      <label className="field"><span>作品タイトル（必須）</span><input {...text('title')} /></label>
      <label className="field"><span>ふりがな（五十音順の並び替えに使います）</span><input {...text('titleKana')} /></label>
      <div className="field-row">
        <label className="field"><span>作者</span><input {...text('author')} /></label>
        <label className="field"><span>出版社</span><input {...text('publisher')} /></label>
      </div>
      <label className="field"><span>ステータス</span>
        <select value={draft.status} onChange={(e) => setField('status', e.target.value as WorkStatus, true)}>
          {WORK_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </label>
      <label className="field"><span>別名・検索キーワード（複数ある場合は | で区切る）</span><input {...text('aliases')} /></label>
      <div className="field-row">
        <label className="field"><span>次回発売予定日</span>
          <input type="date" value={draft.nextReleaseDate} onChange={(e) => setField('nextReleaseDate', e.target.value, true)} />
        </label>
        <label className="field"><span>次回発売予定の巻数・巻名</span><input {...text('nextReleaseVolume')} /></label>
      </div>
      <p className="panel-text">次回発売予定日が空欄のときは、完結・打ち切り・終了・単発の作品は「続刊なし」、それ以外は「発売日未定」と表示されます。完結のあとに、短編集や外伝が出るときは、日付を入れてください。</p>
      <div className="button-row">
        <button type="button" className="secondary" onClick={() => setWebSearch(true)}>Webで新刊発売日を調べる</button>
      </div>
      <label className="field"><span>発売情報メモ</span><textarea rows={3} {...text('releaseNote')} /></label>
      <label className="field"><span>作品メモ</span><textarea rows={4} {...text('note')} /></label>
      {webSearch && <WebSearchDialog work={work} onClose={() => setWebSearch(false)} />}
    </div>
  );
}
