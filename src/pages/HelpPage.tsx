import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { HELP, type HelpItem } from '../content/help';
import { matchesQuery } from '../domain/helpSearch';
import { useScrollRestore } from '../hooks/useScrollRestore';

const textOf = (i: HelpItem) => [i.title, ...(i.body ?? []), ...(i.steps ?? [])].join(' ');

export function HelpPage() {
  const [q, setQ] = useState('');
  useScrollRestore('help', true);

  const categories = useMemo(
    () => HELP.map((c) => ({ ...c, items: c.items.filter((i) => matchesQuery(`${c.title} ${textOf(i)}`, q)) })).filter((c) => c.items.length > 0),
    [q],
  );

  return (
    <div>
      <p className="back-link"><Link to="/more">← 詳細</Link></p>
      <h1 className="page-title">使い方</h1>
      <input type="search" className="search-input" placeholder="キーワードで検索" aria-label="キーワードで検索" value={q} onChange={(e) => setQ(e.target.value)} />
      {categories.length === 0 && <p className="panel-text">該当する説明がありません。</p>}
      {categories.map((c) => (
        <section key={c.id} className="help-category">
          <h2 className="help-category-title">{c.title}</h2>
          {c.items.map((i) => (
            <article key={i.title} className="help-item">
              <h3 className="help-item-title">{i.title}</h3>
              {i.steps && <ol className="help-steps">{i.steps.map((s) => <li key={s}>{s}</li>)}</ol>}
              {i.body?.map((p) => <p key={p} className="help-text">{p}</p>)}
            </article>
          ))}
        </section>
      ))}
    </div>
  );
}
