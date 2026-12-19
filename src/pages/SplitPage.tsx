import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { sortBooks } from '../domain/bookSort';
import { planSplit } from '../domain/operations';
import { useDataStore } from '../state/dataStore';
import { useNoticeStore } from '../state/notice';
import { commitOperation } from '../state/operations';

const nul = (s: string) => s.trim() || null;

/** この作品から、一部の書籍を分けて、新しい作品を作る（7-6）。先に新しい作品の情報を入力し、そのあと書籍を選ぶ */
export function SplitPage() {
  const { workId } = useParams();
  const navigate = useNavigate();
  const phase = useDataStore((s) => s.phase);
  const snapshot = useDataStore((s) => s.snapshot);
  const show = useNoticeStore((s) => s.show);
  const work = snapshot.works.find((w) => w.id === workId && !w.deletedAt && !w.mergedInto);

  const [title, setTitle] = useState('');
  const [kana, setKana] = useState('');
  const [author, setAuthor] = useState<string | null>(null);
  const [publisher, setPublisher] = useState<string | null>(null);
  const [aliases, setAliases] = useState('');
  const [note, setNote] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (phase !== 'ready' || !work) {
    return (
      <div>
        <h1 className="page-title">作品の分割</h1>
        <p className="panel-text">{phase !== 'ready' ? '保存先に接続すると、操作できます。' : '作品が見つかりません。'}</p>
        <Link to="/works">作品一覧へ</Link>
      </div>
    );
  }

  const books = sortBooks(snapshot.books.filter((b) => b.workId === work.id && !b.deletedAt), 'volume');
  const authorValue = author ?? work.author ?? '';
  const publisherValue = publisher ?? work.publisher ?? '';
  const tooMany = picked.size > 0 && picked.size >= books.length;
  const canRun = title.trim() !== '' && picked.size > 0 && !tooMany;

  const toggle = (id: string) =>
    setPicked((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const run = () => {
    try {
      const plan = planSplit(snapshot, {
        workId: work.id,
        newWork: { title, titleKana: nul(kana), author: nul(authorValue), publisher: nul(publisherValue), aliases: nul(aliases), note: nul(note) },
        bookIds: [...picked],
      }, new Date().toISOString(), () => crypto.randomUUID());
      const id = commitOperation(plan);
      show(`${plan.summary}しました。`, id);
      navigate(`/works/${plan.createdWorkIds[0]}`);
    } catch (e) {
      setConfirm(false);
      setError(e instanceof Error ? e.message : '分割できませんでした。');
    }
  };

  return (
    <div>
      <p className="back-link"><Link to={`/works/${work.id}`}>← 作品詳細に戻る</Link></p>
      <h1 className="page-title">作品の分割</h1>
      <p className="panel-text">分割元：<strong>{work.title}</strong>。先に新しい作品の情報を入力し、そのあと分ける書籍を選びます。</p>

      <section className="panel">
        <h2 className="panel-title">1. 新しい作品の情報</h2>
        <label className="field"><span>作品タイトル（必須）</span><input value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <label className="field"><span>ふりがな</span><input value={kana} onChange={(e) => setKana(e.target.value)} /></label>
        <div className="field-row">
          <label className="field"><span>作者</span><input value={authorValue} onChange={(e) => setAuthor(e.target.value)} /></label>
          <label className="field"><span>出版社</span><input value={publisherValue} onChange={(e) => setPublisher(e.target.value)} /></label>
        </div>
        <label className="field"><span>別名・検索キーワード（| で区切る）</span><input value={aliases} onChange={(e) => setAliases(e.target.value)} /></label>
        <label className="field"><span>作品メモ</span><textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        <p className="panel-text">新しい作品は、ステータス「不明」、次回発売予定日「発売日未定」、発売情報メモなしで作られます。</p>
      </section>

      <section className="panel">
        <h2 className="panel-title">2. 新しい作品に移す書籍</h2>
        {books.length === 0 && <p className="panel-text">書籍がありません。</p>}
        <ul className="series-list">
          {books.map((b) => (
            <li key={b.id}>
              <label className="check-row">
                <input type="checkbox" checked={picked.has(b.id)} onChange={() => toggle(b.id)} />
                <span>{b.title}<span className="series-meta">巻数・巻名：{b.volumeLabel ?? '-'}　{b.ownState === '所有' ? '所有' : '未所有'}</span></span>
              </label>
            </li>
          ))}
        </ul>
        <p className="panel-text">ISBN・所有状態・書籍のメモは、そのまま引き継がれます。分割元の作品の情報は、変わりません。</p>
        {tooMany && <p className="panel-error">元の作品に、書籍を1冊以上残してください。</p>}
      </section>

      {error && <p className="panel-error">{error}</p>}
      <div className="button-row">
        <button type="button" disabled={!canRun} onClick={() => setConfirm(true)}>分割する</button>
      </div>

      {confirm && (
        <ConfirmDialog
          title="分割しますか？"
          confirmLabel="分割する"
          message={
            <>
              <p>「{work.title}」から{picked.size}冊を分けて、新しい作品「{title.trim()}」を作ります。</p>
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
