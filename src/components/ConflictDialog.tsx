import type { ColumnDef } from '../domain/rowMapper';
import { TABLE_COLUMNS } from '../domain/schema';
import type { TableName } from '../domain/types';
import { useDataStore } from '../state/dataStore';
import type { Conflict } from '../storage/StorageAdapter';

type Row = Record<string, unknown>;

const TABLE_LABEL: Partial<Record<TableName, string>> = { works: '作品', books: '書籍' };
const IGNORED_FIELDS = ['version', 'updatedAt'];

function show(v: unknown): string {
  if (v === null || v === undefined || v === '') return '-';
  const text = String(v);
  return text.length > 60 ? `${text.slice(0, 60)}…` : text;
}

function formatDateTime(iso: unknown): string {
  const d = new Date(String(iso ?? ''));
  if (Number.isNaN(d.getTime())) return '-';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}年${p(d.getMonth() + 1)}月${p(d.getDate())}日 ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** 手元と保存先で値が違う項目だけを返す */
function differences(c: Conflict): { header: string; local: unknown; remote: unknown }[] {
  const local = c.local as Row;
  const remote = c.remote as Row | null;
  if (!remote) return [];
  const columns = TABLE_COLUMNS[c.table] as unknown as readonly ColumnDef<Row>[];
  return columns
    .filter((col) => !IGNORED_FIELDS.includes(col.key))
    .filter((col) => (local[col.key] ?? null) !== (remote[col.key] ?? null))
    .map((col) => ({ header: col.header, local: local[col.key], remote: remote[col.key] }));
}

export function ConflictDialog() {
  const open = useDataStore((s) => s.conflictDialogOpen);
  const conflicts = useDataStore((s) => s.conflicts);
  const resolveConflict = useDataStore((s) => s.resolveConflict);
  const resolveAll = useDataStore((s) => s.resolveAll);
  const closeConflicts = useDataStore((s) => s.closeConflicts);
  if (!open || conflicts.length === 0) return null;

  return (
    <div className="dialog-backdrop">
      <div className="dialog dialog-wide" role="dialog" aria-modal="true" aria-labelledby="conflict-title">
        <h2 id="conflict-title" className="dialog-title">他の端末で先に変更されたデータがあります</h2>
        <p className="panel-text">
          どちらの内容を使うか、項目ごとに選んでください。すべて決めるまで、保存は行われません（{conflicts.length}件）。
        </p>

        <div className="conflict-list">
          {conflicts.map((c) => {
            const local = c.local as Row;
            const remote = c.remote as Row | null;
            const diffs = differences(c);
            return (
              <section key={`${c.table}:${c.key}`} className="conflict-card">
                <h3 className="conflict-title">
                  {TABLE_LABEL[c.table] ?? c.table}：{show(local.title ?? remote?.title)}
                </h3>
                {remote ? (
                  <>
                    <p className="panel-text">保存先の更新：{formatDateTime(remote.updatedAt)}</p>
                    {diffs.length > 0 ? (
                      <div className="table-scroll">
                        <table className="diff-table">
                          <thead>
                            <tr><th>項目</th><th>この端末</th><th>保存先</th></tr>
                          </thead>
                          <tbody>
                            {diffs.map((d) => (
                              <tr key={d.header}>
                                <th scope="row">{d.header}</th>
                                <td>{show(d.local)}</td>
                                <td>{show(d.remote)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p className="panel-text">内容は同じですが、更新の履歴が異なります。</p>
                    )}
                  </>
                ) : (
                  <p className="panel-text">保存先では、この項目が完全に削除されています。</p>
                )}
                <div className="button-row">
                  <button type="button" onClick={() => resolveConflict(c, 'local')}>
                    {remote ? 'この端末の内容にする' : 'この端末の内容で残す'}
                  </button>
                  <button type="button" className="secondary" onClick={() => resolveConflict(c, 'remote')}>
                    {remote ? '保存先の内容にする' : '削除のままにする'}
                  </button>
                </div>
              </section>
            );
          })}
        </div>

        <div className="button-row dialog-footer">
          <button
            type="button"
            className="secondary"
            onClick={() => {
              if (window.confirm('競合している項目をすべて、この端末の内容で上書きします。よろしいですか？')) resolveAll('local');
            }}
          >
            すべてこの端末の内容にする
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              if (window.confirm('競合している項目をすべて、保存先の内容にします。この端末の変更は破棄されます。よろしいですか？')) resolveAll('remote');
            }}
          >
            すべて保存先の内容にする
          </button>
          <button type="button" className="link-button" onClick={closeConflicts}>あとで決める</button>
        </div>
      </div>
    </div>
  );
}
