import { useInAppNotify } from '../state/notifications';

export function NotifyCard() {
  const { lines, clear } = useInAppNotify();
  if (lines.length === 0) return null;
  return (
    <section className="notify-card" role="status" aria-label="発売予定のお知らせ">
      <div className="notify-head">
        <strong>発売予定のお知らせ</strong>
        <button type="button" className="link-button" onClick={clear}>閉じる</button>
      </div>
      <ul className="notify-list">
        {lines.map((l) => <li key={l}>{l}</li>)}
      </ul>
    </section>
  );
}
