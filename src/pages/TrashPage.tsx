import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { formatDateJa, toDateString } from '../domain/date';
import { permanentDeleteWork, purgeDate, restoreWork, TRASH_DAYS, trashContents } from '../domain/trash';
import type { Book, Work } from '../domain/types';
import { useDataStore } from '../state/dataStore';

type Target = { kind: 'work'; work: Work } | { kind: 'book'; book: Book };

const day = (iso: string | null) => (iso ? formatDateJa(toDateString(new Date(iso))) ?? '-' : '-');
const byDeletedDesc = (a: { deletedAt: string | null }, b: { deletedAt: string | null }) =>
  (b.deletedAt ?? '').localeCompare(a.deletedAt ?? '');

export function TrashPage() {
  const phase = useDataStore((s) => s.phase);
  const snapshot = useDataStore((s) => s.snapshot);
  const edit = useDataStore((s) => s.edit);
  const remove = useDataStore((s) => s.remove);
  const [target, setTarget] = useState<Target | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [emptying, setEmptying] = useState(false);

  if (phase !== 'ready') {
    return (
      <div>
        <h1 className="page-title">ゴミ箱</h1>
        <p className="panel-text">{phase === 'loading' ? '読み込み中…' : '保存先に接続すると、ゴミ箱が表示されます。'}</p>
        {phase !== 'loading' && <Link to="/settings">設定へ</Link>}
      </div>
    );
  }

  const works = snapshot.works.filter((w) => w.deletedAt).sort(byDeletedDesc);
  const workById = new Map(snapshot.works.map((w) => [w.id, w]));
  // 作品と同時に削除された書籍は、作品の項目にまとめて表示する
  const books = snapshot.books
    .filter((b) => b.deletedAt && !(workById.get(b.workId)?.deletedAt === b.deletedAt))
    .sort(byDeletedDesc);
  const booksOf = (w: Work) => snapshot.books.filter((b) => b.workId === w.id && b.deletedAt === w.deletedAt).length;

  const restoreW = (w: Work) => {
    const r = restoreWork(w, snapshot.books);
    edit('works', [r.work]);
    if (r.books.length) edit('books', r.books);
    setMessage(`作品「${w.title}」を元に戻しました。`);
  };

  const restoreB = (b: Book) => {
    edit('books', [{ ...b, deletedAt: null }]);
    setMessage(`書籍「${b.title}」を元に戻しました。`);
  };

  const confirmPermanent = () => {
    if (!target) return;
    if (target.kind === 'work') {
      const r = permanentDeleteWork(snapshot, target.work.id);
      remove('books', r.books);
      remove('works', r.works);
      setMessage(`作品「${target.work.title}」を完全に削除しました。`);
    } else {
      remove('books', [target.book]);
      setMessage(`書籍「${target.book.title}」を完全に削除しました。`);
    }
    setTarget(null);
  };

  const empty = works.length === 0 && books.length === 0;
  const all = trashContents(snapshot);

  const emptyTrash = () => {
    remove('books', all.books);
    remove('works', all.works);
    setMessage(`ゴミ箱を空にしました（作品 ${all.works.length}件、書籍 ${all.books.length}冊を完全に削除）。`);
    setEmptying(false);
  };

  return (
    <div>
      <h1 className="page-title">ゴミ箱</h1>
      <p className="panel-text">
        削除したデータは、{TRASH_DAYS}日間ここに残り、期限を過ぎると自動で完全に削除されます。件数：作品 {works.length}件、書籍 {books.length}冊
      </p>
      {!empty && (
        <div className="button-row">
          <button type="button" className="danger" onClick={() => setEmptying(true)}>ゴミ箱を空にする</button>
        </div>
      )}
      {message && <p className="scan-feedback" role="status">{message}</p>}
      {empty && <p className="panel-text">ゴミ箱は空です。</p>}

      {works.length > 0 && (
        <section>
          <h2 className="panel-title">作品</h2>
          <ul className="trash-list">
            {works.map((w) => (
              <li key={w.id} className="trash-item">
                <div className="trash-main">
                  <strong className="trash-title">{w.title}</strong>
                  <span className="trash-meta">
                    書籍 {booksOf(w)}冊を含む　削除 {day(w.deletedAt)}　完全削除予定 {formatDateJa(purgeDate(w.deletedAt!))}
                  </span>
                </div>
                <div className="button-row trash-actions">
                  <button type="button" onClick={() => restoreW(w)}>元に戻す</button>
                  <button type="button" className="danger" onClick={() => setTarget({ kind: 'work', work: w })}>完全に削除</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {books.length > 0 && (
        <section>
          <h2 className="panel-title">書籍</h2>
          <ul className="trash-list">
            {books.map((b) => {
              const w = workById.get(b.workId);
              const workInTrash = Boolean(w?.deletedAt);
              return (
                <li key={b.id} className="trash-item">
                  <div className="trash-main">
                    <strong className="trash-title">{b.title}</strong>
                    <span className="trash-meta">
                      作品：{w?.title ?? '-'}{workInTrash ? '（ゴミ箱）' : ''}　削除 {day(b.deletedAt)}　完全削除予定 {formatDateJa(purgeDate(b.deletedAt!))}
                    </span>
                    {workInTrash && <span className="trash-meta">この書籍は、作品を元に戻したあとで、元に戻せます。</span>}
                  </div>
                  <div className="button-row trash-actions">
                    <button type="button" disabled={workInTrash || !w} onClick={() => restoreB(b)}>元に戻す</button>
                    <button type="button" className="danger" onClick={() => setTarget({ kind: 'book', book: b })}>完全に削除</button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {emptying && (
        <ConfirmDialog
          title="ゴミ箱を空にしますか？"
          danger
          requireText="削除"
          confirmLabel="すべて完全に削除する"
          message={<p>ゴミ箱の中身すべて（作品 {all.works.length}件、書籍 {all.books.length}冊）を完全に削除します。<strong>この操作は元に戻せません。</strong></p>}
          onConfirm={emptyTrash}
          onCancel={() => setEmptying(false)}
        />
      )}

      {target && (
        <ConfirmDialog
          title="完全に削除しますか？"
          danger
          requireText="削除"
          confirmLabel="完全に削除する"
          message={
            target.kind === 'work' ? (
              <p>作品「{target.work.title}」と、その書籍すべてを完全に削除します。<strong>この操作は元に戻せません。</strong></p>
            ) : (
              <p>書籍「{target.book.title}」を完全に削除します。<strong>この操作は元に戻せません。</strong></p>
            )
          }
          onConfirm={confirmPermanent}
          onCancel={() => setTarget(null)}
        />
      )}
    </div>
  );
}
