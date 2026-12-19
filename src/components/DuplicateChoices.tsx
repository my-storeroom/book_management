import { overwriteChanges, type DupChoice, type Duplicate } from '../domain/operations';

interface Props {
  dups: readonly Duplicate[];
  decisions: Readonly<Record<string, DupChoice | undefined>>;
  onChange: (bookId: string, choice: DupChoice) => void;
}

const own = (s: string | null) => s ?? '未所有';

/** 移動先に同じISBNの書籍がある場合の確認（8-1）。1冊ずつ、扱いを選ぶ */
export function DuplicateChoices({ dups, decisions, onChange }: Props) {
  if (dups.length === 0) return null;
  return (
    <section className="panel">
      <h2 className="panel-title">同じISBNの書籍があります（{dups.length}冊）</h2>
      <p className="panel-text">1冊ずつ、扱いを選んでください。選ぶまで実行できません。重複していない書籍は、確認なしで移動します。</p>
      {dups.map((d) => {
        const choice = decisions[d.book.id];
        const name = `dup-${d.book.id}`;
        const changes = choice === 'overwrite' ? overwriteChanges(d.existing, d.book) : [];
        return (
          <div key={d.book.id} className="dup-card">
            <p className="dup-line"><strong>{d.book.title}</strong>（{own(d.book.ownState)}）　ISBN {d.book.isbn}</p>
            <p className="dup-line">移動先にある書籍：{d.existing.title}（{own(d.existing.ownState)}）{d.existingIsMoving ? '　※同時に移動する書籍' : ''}</p>
            <label className="check-row">
              <input type="radio" name={name} checked={choice === 'cancel'} onChange={() => onChange(d.book.id, 'cancel')} />
              <span>取り消す（この書籍は移動しない）</span>
            </label>
            <label className="check-row">
              <input type="radio" name={name} checked={choice === 'both'} onChange={() => onChange(d.book.id, 'both')} />
              <span>重複として登録する（両方の書籍を残す）</span>
            </label>
            {!d.existingIsMoving && (
              <label className="check-row">
                <input type="radio" name={name} checked={choice === 'overwrite'} onChange={() => onChange(d.book.id, 'overwrite')} />
                <span>上書きする（移動する書籍の情報で、移動先の書籍を更新）</span>
              </label>
            )}
            {choice === 'overwrite' && (
              <div className="dup-changes">
                {changes.length === 0 ? <p className="panel-text">変更される項目はありません。</p> : (
                  <ul className="dialog-list">
                    {changes.map((c) => <li key={c.label}>{c.label}：{c.from} → <strong>{c.to}</strong></li>)}
                  </ul>
                )}
                <p className="panel-text">上書きしたあと、移動する書籍はゴミ箱に入ります。</p>
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
