import { useInAppNotify } from '../state/notifications';

/** アプリ内のお知らせ（ブラウザ通知が使えないとき） */
export function NotifyCard() {
  const { groups, clear } = useInAppNotify();
  if (groups.length === 0) return null;
  return (
    <section className="notify-card" role="status" aria-label="お知らせ">
      <div className="notify-head">
        <strong>お知らせ</strong>
        <button type="button" className="link-button" onClick={clear}>閉じる</button>
      </div>
      {groups.map((g) => (
        <div key={g.title}>
          <p className="notify-title">{g.title}</p>
          <ul className="notify-list">
            {g.lines.map((l) => <li key={l}>{l}</li>)}
          </ul>
        </div>
      ))}
    </section>
  );
}
