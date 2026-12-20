import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { FAQ, type FaqItem } from '../content/faq';
import { faqLayout, matchesQuery } from '../domain/helpSearch';
import { useScrollRestore } from '../hooks/useScrollRestore';

function Item({ item }: { item: FaqItem }) {
  return (
    <details className="faq-item">
      <summary>{item.q}</summary>
      <p className="help-text">{item.a}</p>
    </details>
  );
}

export function FaqPage() {
  const [q, setQ] = useState('');
  useScrollRestore('faq', true);

  const shown = useMemo(() => FAQ.filter((f) => matchesQuery(`${f.q} ${f.a}`, q)), [q]);
  // 件数が10件以下なら一覧、11件以上ならカテゴリー分け（質問・回答の両方を検索できる）
  const layout = faqLayout(FAQ.length);
  const categories = [...new Set(shown.map((f) => f.category))];

  return (
    <div>
      <p className="back-link"><Link to="/more">← 詳細</Link></p>
      <h1 className="page-title">Q&A</h1>
      <input type="search" className="search-input" placeholder="質問・回答をキーワードで検索" aria-label="キーワードで検索" value={q} onChange={(e) => setQ(e.target.value)} />
      {shown.length === 0 && <p className="panel-text">該当するQ&Aがありません。</p>}
      {layout === 'list'
        ? shown.map((f) => <Item key={f.q} item={f} />)
        : categories.map((c) => (
            <section key={c} className="help-category">
              <h2 className="help-category-title">{c}</h2>
              {shown.filter((f) => f.category === c).map((f) => <Item key={f.q} item={f} />)}
            </section>
          ))}
    </div>
  );
}
