import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useNoticeStore } from '../state/notice';
import { undoOperation } from '../state/operations';

export function NoticeBar() {
  const { message, undoId, link, clear, show } = useNoticeStore();

  useEffect(() => {
    if (!message) return;
    const t = setTimeout(clear, 15000);
    return () => clearTimeout(t);
  }, [message, clear]);

  if (!message) return null;

  const undo = () => {
    if (!undoId) return;
    const r = undoOperation(undoId);
    if (r.ok) show('操作を取り消しました。');
    else show(r.message);
  };

  return (
    <div className="notice-bar" role="status">
      <span>{message}</span>
      {link && <Link to={link.to} onClick={clear}>{link.label}</Link>}
      {undoId && <button type="button" className="link-button" onClick={undo}>取り消す</button>}
      <button type="button" className="link-button" onClick={clear} aria-label="閉じる">×</button>
    </div>
  );
}
