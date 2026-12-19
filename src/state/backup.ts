import { backupFileName, buildBackup, planRestore, type BackupFile } from '../domain/backup';
import { TABLES } from '../domain/schema';
import type { Snapshot } from '../domain/types';
import { downloadText } from '../services/download';
import { useDataStore } from './dataStore';

/** 現在のデータを、バックアップファイルとしてダウンロードする（手動のみ。自動のバックアップはしない） */
export function downloadBackup(): void {
  const now = new Date();
  const backup = buildBackup(useDataStore.getState().snapshot, now.toISOString());
  downloadText(backupFileName(now), JSON.stringify(backup, null, 2));
}

/** 現在のデータを、バックアップの内容で上書きする。保存は、通常の自動保存と同じ */
export function restoreFromBackup(backup: BackupFile): void {
  const s = useDataStore.getState();
  if (s.phase !== 'ready') throw new Error('保存先に接続してから、復元してください。');
  if (s.recovery) throw new Error('先に、未保存の変更の復旧の確認を済ませてください。');

  const plan = planRestore(s.snapshot, backup.data);
  for (const t of TABLES) {
    if (plan[t].removes.length) useDataStore.getState().remove(t, plan[t].removes as unknown as Snapshot[typeof t]);
  }
  for (const t of TABLES) {
    if (plan[t].upserts.length) useDataStore.getState().edit(t, plan[t].upserts as unknown as Snapshot[typeof t]);
  }
}
