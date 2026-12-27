import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { BookEditDialog } from '../components/BookEditDialog';
import { OwnedCount } from '../components/OwnedCount';
import { sortBooks, type BookSortBy } from '../domain/bookSort';
import { countBooks } from '../domain/counts';
import { formatDateJa, toDateString } from '../domain/date';
import { nextReleaseText } from '../domain/status';
import { trashWork } from '../domain/trash';
import type { Book } from '../domain/types';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ManageMenuDialog } from '../components/ManageMenuDialog';
import { MoveBooksDialog } from '../components/MoveBooksDialog';
import { WebSearchDialog } from '../components/WebSearchDialog';
import { SeriesImportDialog } from '../components/SeriesImportDialog';
import { useScrollRestore } from '../hooks/useScrollRestore';
import { useDataStore } from '../state/dataStore';
import { loadListSearch } from '../state/listLocation';

const dash = (v: string | null | undefined) => v || '-';

function GearIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path fill="currentColor" d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.488.488 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z" />
    </svg>
  );
}

function OwnToggle({ book }: { book: Book }) {
  const edit = useDataStore((s) => s.edit);
  const owned = book.ownState === '所有';
  const set = (value: '所有' | '未所有') => {
    if ((book.ownState ?? '未所有') !== value) edit('books', [{ ...book, ownState: value }]); // 変更後すぐ保存（17-3）
  };
  return (
    <div className="segmented" role="group" aria-label="所有状態">
      <button type="button" className={owned ? 'seg-on' : 'seg-off'} aria-pressed={owned} onClick={() => set('所有')}>所有</button>
      <button type="button" className={!owned ? 'seg-on' : 'seg-off'} aria-pressed={!owned} onClick={() => set('未所有')}>未所有</button>
    </div>
  );
}

export function WorkDetailPage() {
  const { workId } = useParams();
  const phase = useDataStore((s) => s.phase);
  const snapshot = useDataStore((s) => s.snapshot);
  const [sortBy, setSortBy] = useState<BookSortBy>('volume');
  const [editing, setEditing] = useState<Book | null>(null);
  const [importing, setImporting] = useState(false);
  const [deletingBook, setDeletingBook] = useState<Book | null>(null);
  const [deletingWork, setDeletingWork] = useState(false);
  const [moving, setMoving] = useState(false);
  const [menu, setMenu] = useState(false);
  const [webSearch, setWebSearch] = useState(false);
  const edit = useDataStore((s) => s.edit);
  const navigate = useNavigate();
  const today = toDateString(new Date());
  useScrollRestore(`work:${workId}`, phase === 'ready');

  const work = snapshot.works.find((w) => w.id === workId && !w.deletedAt && !w.mergedInto);
  const books = useMemo(
    () => sortBooks(snapshot.books.filter((b) => b.workId === workId && !b.deletedAt), sortBy),
    [snapshot.books, workId, sortBy],
  );

  if (phase !== 'ready') {
    return (
      <div>
        <h1 className="page-title">作品詳細</h1>
        <p className="panel-text">{phase === 'loading' ? '読み込み中…' : '保存先に接続すると、作品が表示されます。'}</p>
        {phase !== 'loading' && <Link to="/settings">設定へ</Link>}
      </div>
    );
  }
  if (!work) {
    return (
      <div>
        <h1 className="page-title">作品が見つかりません</h1>
        <Link to={{ pathname: '/works', search: loadListSearch() }}>作品一覧へ戻る</Link>
      </div>
    );
  }

  const counts = countBooks(books, today);

  const deleteBook = () => {
    if (!deletingBook) return;
    edit('books', [{ ...deletingBook, deletedAt: new Date().toISOString() }]);
    setDeletingBook(null);
  };

  const deleteWork = () => {
    const r = trashWork(work, snapshot.books, new Date().toISOString());
    edit('works', [r.work]);
    if (r.books.length) edit('books', r.books);
    navigate({ pathname: '/works', search: loadListSearch() });
  };

  return (
    <div>
      <p className="back-link"><Link to={{ pathname: '/works', search: loadListSearch() }}>← 作品一覧</Link></p>
      <div className="detail">
        <section className="detail-info">
          <div className="detail-head">
            <h1 className="detail-title">{work.title}</h1>
            <button type="button" className="icon-button" aria-label="作品の整理（統合・分割・移動）" title="統合・分割・移動" onClick={() => setMenu(true)}>
              <GearIcon />
            </button>
          </div>
          <p className="detail-count">所有冊数／総冊数　<OwnedCount owned={counts.owned} total={counts.total} /></p>
          <div className="button-row">
            <Link to={`/works/${work.id}/edit`} className="button-link">作品情報を編集</Link>
            <button type="button" className="secondary" onClick={() => setWebSearch(true)}>Webで新刊発売日を調べる</button>
          </div>

          {work.coverUrl && <img className="cover" src={work.coverUrl} alt="" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
          <dl className="info-list">
            <dt>ふりがな</dt><dd>{dash(work.titleKana)}</dd>
            <dt>作者</dt><dd>{dash(work.author)}</dd>
            <dt>出版社</dt><dd>{dash(work.publisher)}</dd>
            <dt>ステータス</dt><dd>{work.status}</dd>
            <dt>別名・検索キーワード</dt><dd>{dash(work.aliases?.split('|').join('、'))}</dd>
            <dt>次回発売予定日</dt><dd>{nextReleaseText(work)}</dd>
            <dt>次回発売予定の巻数・巻名</dt><dd>{dash(work.nextReleaseVolume)}</dd>
            <dt>発売情報メモ</dt><dd className="pre">{dash(work.releaseNote)}</dd>
            <dt>発売情報の確認日</dt><dd>{formatDateJa(work.releaseCheckedOn) ?? '-'}</dd>
            <dt>作品メモ</dt><dd className="pre">{dash(work.note)}</dd>
          </dl>
          <div className="button-row danger-zone">
            <button type="button" className="danger" onClick={() => setDeletingWork(true)}>この作品を削除</button>
          </div>
        </section>

        <section className="detail-books">
          <div className="button-row series-row">
            <button type="button" className="secondary" onClick={() => setImporting(true)}>刊行情報を取得して未所有の本を追加</button>
          </div>
          <div className="books-head">
            <h2 className="panel-title">書籍（{books.length}冊）</h2>
            <label className="inline-field">
              <span>並び順</span>
              <select value={sortBy} onChange={(e) => setSortBy(e.target.value as BookSortBy)}>
                <option value="volume">巻数順</option>
                <option value="release">発売日順</option>
              </select>
            </label>
          </div>
          {books.length === 0 && <p className="panel-text">書籍がありません。</p>}
          <ul className="book-list">
            {books.map((b) => (
              <li key={b.id} className="book-row">
                <div className="book-main">
                  <span className="book-vol">{dash(b.volumeLabel)}</span>
                  <span className="book-title">{b.title}</span>
                  <span className="book-date">
                    {formatDateJa(b.releaseDate) ?? '-'}
                    {b.releaseDate && b.releaseDate > today && <span className="badge-pre">発売前</span>}
                  </span>
                  {b.note && <span className="book-note">メモ：{b.note}</span>}
                </div>
                <div className="book-actions">
                  <OwnToggle book={b} />
                  <button type="button" className="secondary" onClick={() => setEditing(b)}>編集</button>
                  <button type="button" className="danger" onClick={() => setDeletingBook(b)}>削除</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
      {deletingBook && (
        <ConfirmDialog
          title="書籍をゴミ箱へ移動しますか？"
          danger
          confirmLabel="ゴミ箱へ移動"
          message={<p>「{deletingBook.title}」をゴミ箱へ移動します。30日以内なら、ゴミ箱から元に戻せます。</p>}
          onConfirm={deleteBook}
          onCancel={() => setDeletingBook(null)}
        />
      )}
      {deletingWork && (
        <ConfirmDialog
          title="作品をゴミ箱へ移動しますか？"
          danger
          confirmLabel="ゴミ箱へ移動"
          message={<p>作品「{work.title}」と、書籍{books.length}冊をゴミ箱へ移動します。30日以内なら、ゴミ箱から元に戻せます。</p>}
          onConfirm={deleteWork}
          onCancel={() => setDeletingWork(false)}
        />
      )}
      {webSearch && <WebSearchDialog work={work} onClose={() => setWebSearch(false)} />}
      {menu && (
        <ManageMenuDialog
          onMerge={() => navigate(`/works/${work.id}/merge`)}
          onSplit={() => navigate(`/works/${work.id}/split`)}
          onMove={() => { setMenu(false); setMoving(true); }}
          onClose={() => setMenu(false)}
        />
      )}
      {moving && <MoveBooksDialog work={work} onClose={() => setMoving(false)} />}
      {importing && <SeriesImportDialog work={work} onClose={() => setImporting(false)} />}
      {editing && <BookEditDialog key={editing.id} book={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
