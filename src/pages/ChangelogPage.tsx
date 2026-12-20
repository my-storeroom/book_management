import { Link } from 'react-router-dom';
import { CHANGELOG } from '../content/changelog';
import { formatDateJa } from '../domain/date';
import { APP_VERSION } from '../version';

export function ChangelogPage() {
  return (
    <div>
      <p className="back-link"><Link to="/more">← 詳細</Link></p>
      <h1 className="page-title">更新履歴</h1>
      <p className="panel-text">現在のバージョン：Ver.{APP_VERSION}</p>
      {CHANGELOG.map((e) => (
        <section key={e.version} className="help-category">
          <h2 className="help-category-title">Ver.{e.version}　<span className="changelog-date">{formatDateJa(e.date)}</span></h2>
          <ul className="help-steps">{e.items.map((i) => <li key={i}>{i}</li>)}</ul>
        </section>
      ))}
    </div>
  );
}
