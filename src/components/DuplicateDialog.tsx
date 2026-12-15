import { useState } from 'react';
import { differences, type BookUpdateField } from '../domain/registration';
import type { Book } from '../domain/types';
import { useDataStore } from '../state/dataStore';
import { useRegisterStore, type ItemState } from '../state/registerStore';

const FIELD_LABEL: Record<BookUpdateField, string> = {
  title: '書籍タイトル', volumeLabel: '巻数・巻名', releaseDate: '発売日',
};

function oldValue(b: Book, f: BookUpdateField): string {
  return (f === 'title' ? b.title : f === 'volumeLabel' ? b.volumeLabel : b.releaseDate) || '-';
}
function newValue(i: ItemState, f: BookUpdateField): string {
  return (f === 'title' ? i.title : f === 'volumeLabel' ? i.volumeLabel : i.releaseDate) || '-';
}

/** 同じISBNが登録済みの本について、どうするかを1冊ずつ確認する（4-4、4-5、4-6） */
export function DuplicateDialog({ item, existing }: { item: ItemState; existing: Book }) {
  const setDecision = useRegisterStore((s) => s.setDecision);
  const cancel = useRegisterStore((s) => s.cancelRegister);
  const works = useDataStore((s) => s.snapshot.works);
  const [fields, setFields] = useState<BookUpdateField[]>([]);

  const diffs = differences(existing, item);
  const workTitle = works.find((w) => w.id === existing.workId)?.title ?? '-';
  const owned = existing.ownState === '所有';
  const toggle = (f: BookUpdateField) => setFields((cur) => (cur.includes(f) ? cur.filter((x) => x !== f) : [...cur, f]));

  return (
    <div className="dialog-backdrop">
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="dup-title">
        <h2 id="dup-title" className="dialog-title">すでに登録されている本です</h2>
        <ul className="dialog-list">
          <li>作品：{workTitle}</li>
          <li>書籍：{existing.title}{existing.volumeLabel ? `（${existing.volumeLabel}）` : ''}</li>
          <li>ISBN：{existing.isbn}</li>
          <li>状態：<strong>{owned ? '所有' : '未所有'}</strong></li>
        </ul>

        {diffs.length > 0 && (
          <div className="dup-diffs">
            <p className="panel-text">取得した情報と違う項目があります。新しい情報で更新する項目を選べます。</p>
            {diffs.map((f) => (
              <label key={f} className="check-row">
                <input type="checkbox" checked={fields.includes(f)} onChange={() => toggle(f)} />
                <span>{FIELD_LABEL[f]}：{oldValue(existing, f)} → {newValue(item, f)}</span>
              </label>
            ))}
          </div>
        )}

        <div className="button-row">
          {!owned && (
            <button type="button" onClick={() => setDecision(item.id, { action: 'setOwned', updateFields: fields })}>
              所有に変更する
            </button>
          )}
          <button
            type="button"
            className={owned ? undefined : 'secondary'}
            onClick={() => setDecision(item.id, { action: 'register', updateFields: [] })}
          >
            重複として別に登録する
          </button>
          <button type="button" className="secondary" onClick={() => setDecision(item.id, { action: 'skip', updateFields: fields })}>
            {owned ? '登録しない' : '所有は変更しない'}
          </button>
        </div>
        <div className="button-row">
          <button type="button" className="link-button" onClick={cancel}>登録を中止して一覧に戻る</button>
        </div>
      </div>
    </div>
  );
}
