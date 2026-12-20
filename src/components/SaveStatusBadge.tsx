import { useDataStore } from '../state/dataStore';

const LABELS = {
  saved: '保存済み',
  saving: '保存中…',
  dirty: '未保存の変更あり',
  offline: 'オフライン',
  error: '保存エラー',
  conflict: '競合あり',
} as const;

export function SaveStatusBadge() {
  const phase = useDataStore((s) => s.phase);
  const saveStatus = useDataStore((s) => s.saveStatus);
  const flush = useDataStore((s) => s.flush);
  const openConflicts = useDataStore((s) => s.openConflicts);
  const signIn = useDataStore((s) => s.signIn);

  let label: string;
  let tone: string = saveStatus;
  if (phase === 'noTarget') { label = '保存先が未設定'; tone = 'idle'; }
  else if (phase === 'needsAuth') { label = '再接続が必要'; tone = 'error'; }
  else if (phase === 'loading') { label = '読み込み中…'; tone = 'saving'; }
  else label = LABELS[saveStatus];

  const canRetry = phase === 'ready' && (saveStatus === 'offline' || saveStatus === 'error');

  return (
    <div className={`status-badge status-${tone}`} role="status">
      <span>{label}</span>
      {phase === 'needsAuth' && (
        <button type="button" className="link-button" onClick={() => void signIn()}>再接続</button>
      )}
      {phase === 'ready' && saveStatus === 'conflict' && (
        <button type="button" className="link-button" onClick={openConflicts}>内容を確認</button>
      )}
      {canRetry && (
        <button type="button" className="link-button" onClick={() => void flush()}>再試行</button>
      )}
    </div>
  );
}
