import type { Book, Work } from '../domain/types';
import { useDataStore } from '../state/dataStore';
import type { TableChange } from '../storage/StorageAdapter';

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}年${p(d.getMonth() + 1)}月${p(d.getDate())}日 ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const MAX_TITLES = 5;

export function RecoveryDialog() {
  const recovery = useDataStore((s) => s.recovery);
  const applyRecovery = useDataStore((s) => s.applyRecovery);
  const discardRecovery = useDataStore((s) => s.discardRecovery);
  if (!recovery) return null;

  const works = (recovery.pending.works ?? { upserts: [], removeKeys: [] }) as unknown as TableChange<Work>;
  const books = (recovery.pending.books ?? { upserts: [], removeKeys: [] }) as unknown as TableChange<Book>;
  const titles = [...works.upserts.map((w) => w.title), ...books.upserts.map((b) => b.title)];

  return (
    <div className="dialog-backdrop">
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="recovery-title">
        <h2 id="recovery-title" className="dialog-title">保存されていない変更が見つかりました</h2>
        <p className="panel-text">
          前回、保存が完了しないまま終了した変更があります（{formatDateTime(recovery.savedAt)}）。
        </p>
        <ul className="dialog-list">
          <li>作品：{works.upserts.length} 件の追加・変更、{works.removeKeys.length} 件の削除</li>
          <li>書籍：{books.upserts.length} 件の追加・変更、{books.removeKeys.length} 件の削除</li>
        </ul>
        {titles.length > 0 && (
          <p className="panel-text">
            {titles.slice(0, MAX_TITLES).join('、')}
            {titles.length > MAX_TITLES && ` ほか${titles.length - MAX_TITLES}件`}
          </p>
        )}
        <div className="button-row">
          <button type="button" onClick={applyRecovery}>変更を復旧して保存する</button>
          <button
            type="button"
            className="danger"
            onClick={() => {
              if (window.confirm('復旧データを破棄して、保存先のデータを使います。破棄した変更は元に戻せません。よろしいですか？')) {
                discardRecovery();
              }
            }}
          >
            破棄して保存先のデータを使う
          </button>
        </div>
      </div>
    </div>
  );
}
