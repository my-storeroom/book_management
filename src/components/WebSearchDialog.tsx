import { useState } from 'react';
import { appendTerm, defaultQuery, nextVolumeLabel, searchUrl } from '../domain/webSearch';
import type { Work } from '../domain/types';
import { useDataStore } from '../state/dataStore';

/**
 * 新刊の発売日を、Webで調べる（11-5）。検索語は自動で作り、直せる。
 * データベースへの掲載は、発売の直前や、発売後になることが多いので、公式サイトやSNSの告知を、自分で探すための補助。
 */
export function WebSearchDialog({ work, onClose }: { work: Work; onClose: () => void }) {
  const books = useDataStore((s) => s.snapshot.books);
  const [query, setQuery] = useState(defaultQuery(work));
  const next = nextVolumeLabel(books.filter((b) => b.workId === work.id));

  const search = () => {
    window.open(searchUrl(query), '_blank', 'noopener,noreferrer'); // ブラウザの新しいタブで、検索結果を開く
  };

  return (
    <div className="dialog-backdrop">
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="web-title">
        <h2 id="web-title" className="dialog-title">Webで新刊の発売日を調べる</h2>
        <p className="panel-text">作品：<strong>{work.title}</strong></p>
        <label className="field">
          <span>検索語（自由に直せます）</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && query.trim()) search(); }}
          />
        </label>
        <p className="panel-text">検索語に足す：</p>
        <div className="button-row chip-row">
          {work.author && <button type="button" className="secondary" onClick={() => setQuery((q) => appendTerm(q, work.author as string))}>＋作者</button>}
          {work.publisher && <button type="button" className="secondary" onClick={() => setQuery((q) => appendTerm(q, work.publisher as string))}>＋出版社</button>}
          {next && <button type="button" className="secondary" onClick={() => setQuery((q) => appendTerm(q, next))}>＋次の巻（{next}）</button>}
          <button type="button" className="secondary" onClick={() => setQuery((q) => appendTerm(q, '予約'))}>＋予約</button>
          <button type="button" className="link-button" onClick={() => setQuery(defaultQuery(work))}>初期に戻す</button>
        </div>
        <div className="button-row">
          <button type="button" disabled={!query.trim()} onClick={search}>ブラウザで検索</button>
          <button type="button" className="secondary" onClick={onClose}>閉じる</button>
        </div>
        <p className="panel-text">日付が分かったら、「作品情報を編集」の次回発売予定日に入れてください。</p>
      </div>
    </div>
  );
}
