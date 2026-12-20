import { useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { formatDateJa, toDateString } from '../domain/date';
import { forgottenBooks, ownershipSummary, recentBooks, releaseInfoStatus, upcomingReleases, type UpcomingItem } from '../domain/home';
import { useScrollRestore } from '../hooks/useScrollRestore';
import { useSessionFlag } from '../hooks/useSessionFlag';
import { useDataStore } from '../state/dataStore';
import { useInAppNotify } from '../state/notifications';

const INITIAL_COUNT = 5;

function ReleaseSection({ title, flagKey, items, empty }: { title: string; flagKey: string; items: UpcomingItem[]; empty: string }) {
  // 「すべて表示」の開閉は、セクションごとに別々に覚える（16-3）
  const [open, setOpen] = useSessionFlag(flagKey);
  const shown = open ? items : items.slice(0, INITIAL_COUNT);
  return (
    <section className="panel">
      <h2 className="panel-title">{title}</h2>
      {items.length === 0 && <p className="panel-text">{empty}</p>}
      <ul className="release-list">
        {shown.map((i) => (
          <li key={i.key}>
            <Link to={`/works/${i.workId}`} className="release-row">
              <span className="release-date">{formatDateJa(i.date)}</span>
              <span className="release-main">{i.workTitle}<span className="release-label">{i.label}</span></span>
            </Link>
          </li>
        ))}
      </ul>
      {items.length > INITIAL_COUNT && (
        <button type="button" className="link-button" onClick={() => setOpen(!open)}>
          {open ? '折りたたむ' : `すべて表示（${items.length}件）`}
        </button>
      )}
    </section>
  );
}

export function HomePage() {
  const phase = useDataStore((s) => s.phase);
  const snapshot = useDataStore((s) => s.snapshot);
  const today = toDateString(new Date());
  useScrollRestore('home', phase === 'ready');

  // 発売予定のお知らせが出ているときは、位置の復元より優先して、いちばん上を見せる（通知を見逃さないため）
  const hasNotice = useInAppNotify((s) => s.lines.length > 0);
  useEffect(() => {
    if (!hasNotice) return;
    const id = requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, 0)));
    return () => cancelAnimationFrame(id);
  }, [hasNotice]);

  const upcoming = useMemo(() => upcomingReleases(snapshot, today), [snapshot, today]);
  const forgotten = useMemo(() => forgottenBooks(snapshot, today), [snapshot, today]);
  const summary = useMemo(() => ownershipSummary(snapshot, today), [snapshot, today]);
  const recent = useMemo(() => recentBooks(snapshot), [snapshot]);
  const info = useMemo(() => releaseInfoStatus(snapshot), [snapshot]);

  return (
    <div>
      <h1 className="page-title">ホーム</h1>

      <Link to="/scan" className="scan-cta">
        <strong>バーコードで本を登録</strong>
        <span>カメラで読み取って、まとめて登録できます</span>
      </Link>

      {phase !== 'ready' ? (
        <section className="panel">
          <p className="panel-text">{phase === 'loading' ? '読み込み中…' : 'データを表示するには、保存先に接続してください。'}</p>
          {phase !== 'loading' && <Link to="/settings">設定へ</Link>}
        </section>
      ) : (
        <>
          <ReleaseSection title="発売予定（来月末まで）" flagKey="upcomingOpen" items={upcoming} empty="来月末までに発売予定の未所有の本はありません。" />
          <ReleaseSection title="買い忘れ候補" flagKey="forgottenOpen" items={forgotten} empty="発売日を過ぎた未所有の本はありません。" />

          <section className="panel">
            <h2 className="panel-title">所有状況</h2>
            <dl className="summary-grid">
              <div><dt>総作品数</dt><dd>{summary.works}</dd></div>
              <div><dt>所有冊数</dt><dd>{summary.owned}</dd></div>
              <div><dt>未所有冊数</dt><dd>{summary.unowned}</dd></div>
            </dl>
          </section>

          <section className="panel">
            <h2 className="panel-title">最近追加した書籍</h2>
            {recent.length === 0 && <p className="panel-text">まだ書籍がありません。</p>}
            <ul className="recent-list">
              {recent.map((b) => (
                <li key={b.id}>
                  <Link to={`/works/${b.workId}`} className="recent-row">
                    <span className="recent-work">{b.workTitle}</span>
                    <span className="recent-title">{b.volumeLabel ? `${b.volumeLabel}　` : ''}{b.title}</span>
                    <span className="recent-date">登録 {formatDateJa(toDateString(new Date(b.createdAt))) ?? '-'}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <section className="panel">
            <h2 className="panel-title">発売情報の更新状況</h2>
            <dl className="info-list compact">
              <dt>最後に確認した日</dt><dd>{formatDateJa(info.lastChecked) ?? '-'}</dd>
              <dt>継続中の作品の次回発売予定日</dt><dd>決まっている {info.withDate}件／未定 {info.undecided}件</dd>
            </dl>
            <p className="panel-text">発売情報は、作品の編集から手入力します。</p>
          </section>
        </>
      )}
    </div>
  );
}
