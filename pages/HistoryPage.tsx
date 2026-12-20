import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { formatDateJa, toDateString } from '../domain/date';
import type { HistoryEntry } from '../domain/types';
import { useDataStore } from '../state/dataStore';
import { HISTORY_LIMIT, undoOperation } from '../state/operations';

function formatTime(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${formatDateJa(toDateString(d))} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** 統合・分割・移動の履歴。直近20件まで、取り消せる */
export function HistoryPage() {
  const phase = useDataStore((s) => s.phase);
  const history = useDataStore((s) => s.snapshot.history);
  const [target, setTarget] = useState<HistoryEntry | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  if (phase !== 'ready') {
    return (
      <div>
        <h1 className="page-title">操作履歴</h1>
        <p className="panel-text">保存先に接続すると、履歴が表示されます。</p>
        <Link to="/settings">設定へ</Link>
      </div>
    );
  }

  const list = [...history].sort((a, b) => b.executedAt.localeCompare(a.executedAt));

  const undo = () => {
    if (!target) return;
    const r = undoOperation(target.id);
    setMessage(r.ok ? `「${target.summary}」を取り消しました。` : r.message);
    setTarget(null);
  };

  return (
    <div>
      <p className="back-link"><Link to="/settings">← 設定</Link></p>
      <h1 className="page-title">操作履歴</h1>
      <p className="panel-text">
        作品の統合・分割と、書籍の移動を、直近{HISTORY_LIMIT}件まで取り消せます。{HISTORY_LIMIT}件を超えると、古い操作は取り消せなくなり、統合で隠れた作品は完全に削除されます。
      </p>
      {message && <p className="scan-feedback" role="status">{message}</p>}
      {list.length === 0 && <p className="panel-text">操作の履歴はありません。</p>}
      <ul className="trash-list">
        {list.map((h) => (
          <li key={h.id} className="trash-item">
            <div className="trash-main">
              <strong className="trash-title"><span className="badge-kind">{h.kind}</span>{h.summary}</strong>
              <span className="trash-meta">{formatTime(h.executedAt)}{h.undoneAt ? `　取り消し済み（${formatTime(h.undoneAt)}）` : ''}</span>
            </div>
            <div className="button-row trash-actions">
              <button type="button" className="secondary" disabled={Boolean(h.undoneAt)} onClick={() => setTarget(h)}>取り消す</button>
            </div>
          </li>
        ))}
      </ul>
      {target && (
        <ConfirmDialog
          title="操作を取り消しますか？"
          confirmLabel="取り消す"
          message={<p>「{target.summary}」を取り消して、操作前の状態に戻します。</p>}
          onConfirm={undo}
          onCancel={() => setTarget(null)}
        />
      )}
    </div>
  );
}
