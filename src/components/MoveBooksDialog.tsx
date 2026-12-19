import { useMemo, useState } from 'react';
import { DuplicateChoices } from './DuplicateChoices';
import { WorkPicker } from './WorkPicker';
import { sortBooks } from '../domain/bookSort';
import { findDuplicates, planMove, type DupChoice } from '../domain/operations';
import type { Work } from '../domain/types';
import { useDataStore } from '../state/dataStore';
import { useNoticeStore } from '../state/notice';
import { commitOperation } from '../state/operations';

/** この作品の書籍を、別の作品へ移動する（8-1） */
export function MoveBooksDialog({ work, onClose }: { work: Work; onClose: () => void }) {
  const snapshot = useDataStore((s) => s.snapshot);
  const show = useNoticeStore((s) => s.show);
  const [destId, setDestId] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [decisions, setDecisions] = useState<Record<string, DupChoice | undefined>>({});
  const [error, setError] = useState<string | null>(null);

  const others = useMemo(() => snapshot.works.filter((w) => w.id !== work.id && !w.deletedAt && !w.mergedInto), [snapshot.works, work.id]);
  const books = useMemo(() => sortBooks(snapshot.books.filter((b) => b.workId === work.id && !b.deletedAt), 'volume'), [snapshot.books, work.id]);
  const pickedBooks = books.filter((b) => picked.has(b.id));
  const dest = others.find((w) => w.id === destId);
  const dups = destId ? findDuplicates(snapshot, pickedBooks, destId) : [];
  const undecided = dups.filter((d) => !decisions[d.book.id]).length;
  const canRun = Boolean(dest) && pickedBooks.length > 0 && undecided === 0;

  const toggle = (id: string) =>
    setPicked((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });

  const run = () => {
    try {
      const plan = planMove(snapshot, { bookIds: [...picked], toWorkId: destId, decisions }, new Date().toISOString());
      const id = commitOperation(plan);
      show(`${plan.summary}しました。`, id);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : '移動できませんでした。');
    }
  };

  return (
    <div className="dialog-backdrop">
      <div className="dialog dialog-wide" role="dialog" aria-modal="true" aria-labelledby="move-title">
        <h2 id="move-title" className="dialog-title">書籍を別の作品へ移動</h2>
        <p className="panel-text">移動元：<strong>{work.title}</strong></p>

        <h3 className="sub-title">移動する書籍</h3>
        {books.length === 0 && <p className="panel-text">書籍がありません。</p>}
        <ul className="series-list">
          {books.map((b) => (
            <li key={b.id}>
              <label className="check-row">
                <input type="checkbox" checked={picked.has(b.id)} onChange={() => toggle(b.id)} />
                <span>{b.title}<span className="series-meta">巻数・巻名：{b.volumeLabel ?? '-'}　{b.ownState === '所有' ? '所有' : '未所有'}</span></span>
              </label>
            </li>
          ))}
        </ul>

        <h3 className="sub-title">移動先の作品</h3>
        <WorkPicker works={others} value={destId} onChange={(id) => { setDestId(id); setDecisions({}); }} />
        {dest && <p className="panel-text">移動先：<strong>{dest.title}</strong></p>}

        <DuplicateChoices dups={dups} decisions={decisions} onChange={(id, c) => setDecisions((d) => ({ ...d, [id]: c }))} />
        {error && <p className="panel-error">{error}</p>}

        <div className="button-row">
          <button type="button" disabled={!canRun} onClick={run}>{pickedBooks.length}冊を移動</button>
          <button type="button" className="secondary" onClick={onClose}>キャンセル</button>
        </div>
        {undecided > 0 && <p className="panel-text">同じISBNの書籍の扱いを、すべて選んでください。</p>}
      </div>
    </div>
  );
}
