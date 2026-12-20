import { Link } from 'react-router-dom';
import { APP_VERSION } from '../version';

export function MorePage() {
  return (
    <div>
      <h1 className="page-title">詳細</h1>
      <div className="menu-list">
        <Link to="/help" className="menu-item"><strong>使い方</strong><span>操作の説明を、キーワードで探せます</span></Link>
        <Link to="/faq" className="menu-item"><strong>Q&A</strong><span>困ったときの、よくある質問です</span></Link>
        <Link to="/changelog" className="menu-item"><strong>更新履歴</strong><span>アプリの更新内容です</span></Link>
      </div>
      <p className="panel-text">Ver.{APP_VERSION}</p>
    </div>
  );
}
