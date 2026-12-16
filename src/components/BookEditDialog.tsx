import { useState } from 'react';
import { ISBN_ERROR_MESSAGES, normalizeIsbn } from '../domain/isbn';
import type { Book, OwnState } from '../domain/types';
import { extractVolumeNumber } from '../domain/volume';
import { useDataStore } from '../state/dataStore';

export function BookEditDialog({ book, onClose }: { book: Book; onClose: () => void }) {
  const edit = useDataStore((s) => s.edit);
  const [title, setTitle] = useState(book.title);
  const [volumeLabel, setVolumeLabel] = useState(book.volumeLabel ?? '');
  const [isbn, setIsbn] = useState(book.isbn ?? '');
  const [releaseDate, setReleaseDate] = useState(book.releaseDate ?? '');
  const [ownState, setOwnState] = useState<OwnState>(book.ownState ?? '未所有');
  const [note, setNote] = useState(book.note ?? '');
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    if (!title.trim()) { setError('書籍タイトルを入力してください。'); return; }
    let nextIsbn: string | null = null;
    if (isbn.trim()) {
      const n = normalizeIsbn(isbn);
      if (!n.ok) { setError(ISBN_ERROR_MESSAGES[n.reason]); return; }
      nextIsbn = n.isbn13;
    }
    const nextDate = releaseDate || null;
    const label = volumeLabel.trim() || null;
    const next: Book = {
      ...book,
      title: title.trim(),
      volumeLabel: label,
      volumeNumber: extractVolumeNumber(label),
      isbn: nextIsbn,
      releaseDate: nextDate,
      // 発売日を変えたとき、直前の発売日を1件だけ残す（11-4）
      prevReleaseDate: nextDate !== book.releaseDate && book.releaseDate ? book.releaseDate : book.prevReleaseDate,
      ownState,
      note: note.trim() || null,
    };
    const changed = (Object.keys(next) as (keyof Book)[]).some((k) => next[k] !== book[k]);
    if (changed) edit('books', [next]);
    onClose();
  };

  return (
    <div className="dialog-backdrop">
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="book-edit-title">
        <h2 id="book-edit-title" className="dialog-title">書籍の編集</h2>
        <label className="field"><span>書籍タイトル（必須）</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <div className="field-row">
          <label className="field"><span>巻数・巻名</span>
            <input value={volumeLabel} onChange={(e) => setVolumeLabel(e.target.value)} /></label>
          <label className="field"><span>発売日</span>
            <input type="date" value={releaseDate} onChange={(e) => setReleaseDate(e.target.value)} /></label>
        </div>
        <label className="field"><span>ISBN</span>
          <input inputMode="numeric" value={isbn} onChange={(e) => setIsbn(e.target.value)} /></label>
        <label className="field"><span>所有状態</span>
          <select value={ownState} onChange={(e) => setOwnState(e.target.value as OwnState)}>
            <option value="所有">所有</option>
            <option value="未所有">未所有</option>
          </select></label>
        <label className="field"><span>メモ</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} /></label>
        {error && <p className="panel-error">{error}</p>}
        <div className="button-row">
          <button type="button" onClick={save}>保存</button>
          <button type="button" className="secondary" onClick={onClose}>キャンセル</button>
        </div>
      </div>
    </div>
  );
}
