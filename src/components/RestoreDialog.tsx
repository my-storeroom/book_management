import { useState } from 'react';
import { formatDateJa, toDateString } from '../domain/date';
import type { BackupFile } from '../domain/backup';
import { useDataStore } from '../state/dataStore';
import { downloadBackup, restoreFromBackup } from '../state/backup';
import { useNoticeStore } from '../state/notice';

interface Props {
  backup: BackupFile;
  counts: { works: number; books: number };
  onClose: () => void;
}

/** バックアップからの復元の確認（2-7）。現在のデータが上書きされることを示し、確認なしには復元しない */
export function RestoreDialog({ backup, counts, onClose }: Props) {
  const snapshot = useDataStore((s) => s.snapshot);
  const show = useNoticeStore((s) => s.show);
  const [saveFirst, setSaveFirst] = useState(true);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);

  const exported = backup.exportedAt ? formatDateJa(toDateString(new Date(backup.exportedAt))) : null;
  const nowWorks = snapshot.works.filter((w) => !w.deletedAt && !w.mergedInto).length;
  const nowBooks = snapshot.books.filter((b) => !b.deletedAt).length;

  const run = () => {
    try {
      if (saveFirst) downloadBackup();
      restoreFromBackup(backup);
      show(`バックアップから復元しました（作品 ${counts.works}件、書籍 ${counts.books}冊）。`);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : '復元できませんでした。');
    }
  };

  return (
    <div className="dialog-backdrop">
      <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="restore-title">
        <h2 id="restore-title" className="dialog-title">バックアップから復元しますか？</h2>
        <ul className="dialog-list">
          <li>バックアップの作成日：{exported ?? '-'}</li>
          <li>バックアップの内容：作品 {counts.works}件、書籍 {counts.books}冊</li>
          <li>現在のデータ：作品 {nowWorks}件、書籍 {nowBooks}冊</li>
        </ul>
        <p className="panel-error">現在のデータは、バックアップの内容で<strong>上書き</strong>されます。バックアップにないデータは、削除されます。</p>
        <label className="check-row">
          <input type="checkbox" checked={saveFirst} onChange={(e) => setSaveFirst(e.target.checked)} />
          <span>復元の前に、現在のデータのバックアップもダウンロードする（おすすめ）</span>
        </label>
        <label className="field">
          <span>確認のため「復元」と入力してください</span>
          <input value={typed} onChange={(e) => setTyped(e.target.value)} />
        </label>
        {error && <p className="panel-error">{error}</p>}
        <div className="button-row">
          <button type="button" className="danger-solid" disabled={typed.trim() !== '復元'} onClick={run}>復元する</button>
          <button type="button" className="secondary" onClick={onClose}>キャンセル</button>
        </div>
      </div>
    </div>
  );
}
