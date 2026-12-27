import { useEffect, useRef } from 'react';
import { NavLink, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ConflictDialog } from './components/ConflictDialog';
import { NoticeBar } from './components/NoticeBar';
import { NotifyCard } from './components/NotifyCard';
import { RecoveryDialog } from './components/RecoveryDialog';
import { UpdatePrompt } from './pwa/UpdatePrompt';
import { SaveStatusBadge } from './components/SaveStatusBadge';
import { ChangelogPage } from './pages/ChangelogPage';
import { FaqPage } from './pages/FaqPage';
import { HelpPage } from './pages/HelpPage';
import { HistoryPage } from './pages/HistoryPage';
import { HomePage } from './pages/HomePage';
import { MergePage } from './pages/MergePage';
import { MorePage } from './pages/MorePage';
import { ScanPage } from './pages/ScanPage';
import { WorkDetailPage } from './pages/WorkDetailPage';
import { WorkEditPage } from './pages/WorkEditPage';
import { WorksPage } from './pages/WorksPage';
import { useDataStore } from './state/dataStore';
import { runAutoNewReleaseCheck } from './state/newReleases';
import { runNotifications } from './state/notifications';
import { loadListSearch } from './state/listLocation';
import { readStartPage, START_PAGES } from './state/startPage';
import { useNoticeStore } from './state/notice';
import { APP_VERSION } from './config';
import { SettingsPage } from './pages/SettingsPage';
import { SplitPage } from './pages/SplitPage';
import { TrashPage } from './pages/TrashPage';

const NAV_ITEMS = [
  { to: '/', label: 'ホーム', end: true },
  { to: '/works', label: '作品一覧', end: false },
  { to: '/scan', label: '登録', end: false },
  { to: '/trash', label: 'ゴミ箱', end: false },
  { to: '/settings', label: '設定', end: false },
  { to: '/more', label: '詳細', end: false },
];

/**
 * 起動時の画面の切り替え。
 *  - 保存先を読み込めていないとき：設定画面を開く（接続の操作のため）
 *  - 読み込めたら：設定で決めた初期画面へ自動で移動する
 * アドレスを直接開いた場合（ルート以外）や、途中で自分で画面を移動した場合は、動かさない。
 */
function useStartRedirect(): void {
  const navigate = useNavigate();
  const location = useLocation();
  const bootstrapped = useDataStore((s) => s.bootstrapped);
  const phase = useDataStore((s) => s.phase);
  const startPage = useDataStore((s) => readStartPage(s.snapshot));
  const initialPath = useRef(location.pathname);
  const st = useRef({ done: false, redirected: false, settingsKey: null as string | null });

  useEffect(() => {
    const t = st.current;
    if (!bootstrapped || t.done) return;
    if (initialPath.current !== '/') { t.done = true; return; }

    if (phase !== 'ready') {
      if (!t.redirected && location.pathname === '/') {
        t.redirected = true;
        navigate('/settings', { replace: true });
      } else if (t.redirected && t.settingsKey === null && location.pathname === '/settings') {
        t.settingsKey = location.key; // 自動で開いた設定画面を覚えておく
      }
      return;
    }

    t.done = true;
    const onRoot = !t.redirected && location.pathname === '/';
    const onAutoSettings = t.redirected && location.pathname === '/settings' && location.key === t.settingsKey;
    if (onRoot || onAutoSettings) {
      const to = START_PAGES[startPage].path;
      if (to !== location.pathname) navigate(to, { replace: true });
    }
  }, [bootstrapped, phase, startPage, location, navigate]);
}

const VERSION_KEY = 'bm.lastVersion';

/** 新しい版に更新されていたら、起動時にお知らせする（更新履歴は、読まなくてもよい） */
function useVersionNotice(): void {
  const show = useNoticeStore((s) => s.show);
  useEffect(() => {
    try {
      const last = localStorage.getItem(VERSION_KEY);
      localStorage.setItem(VERSION_KEY, APP_VERSION);
      if (last !== null && last !== APP_VERSION) {
        show(`新しい版（Ver.${APP_VERSION}）に更新されました。`, undefined, { to: '/changelog', label: '更新履歴を見る' });
      }
    } catch { /* 無視 */ }
  }, [show]);
}

function Layout() {
  useStartRedirect();
  useVersionNotice();
  const phase = useDataStore((s) => s.phase);
  const recovery = useDataStore((s) => s.recovery);
  const targetId = useDataStore((s) => s.targetId);
  // アプリを開いたときに、通知する発売予定を判定する（読み込みと、復旧の確認が終わってから）
  useEffect(() => {
    if (phase === 'ready' && !recovery) {
      void runNotifications();
      runAutoNewReleaseCheck(); // 登録タイトルの新刊を確認する（アプリを開いたときだけ）
    }
  }, [phase, recovery, targetId]);

  return (
    <div className="app">
      <nav className="nav" aria-label="メインメニュー">
        {NAV_ITEMS.map((item) => (
          <NavLink key={item.to} to={item.to === '/works' ? { pathname: '/works', search: loadListSearch() } : item.to} end={item.end} className="nav-link">
            {item.label}
          </NavLink>
        ))}
      </nav>
      <main className="main">
        <div className="statusbar">
          <SaveStatusBadge />
        </div>
        <UpdatePrompt />
        <NoticeBar />
        <NotifyCard />
        <Outlet />
      </main>
      <RecoveryDialog />
      <ConflictDialog />
    </div>
  );
}

function Placeholder({ title }: { title: string }) {
  return <h1 className="page-title">{title}</h1>;
}

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="works" element={<WorksPage />} />
        <Route path="works/:workId" element={<WorkDetailPage />} />
        <Route path="works/:workId/edit" element={<WorkEditPage />} />
        <Route path="works/:workId/merge" element={<MergePage />} />
        <Route path="works/:workId/split" element={<SplitPage />} />
        <Route path="history" element={<HistoryPage />} />
        <Route path="more" element={<MorePage />} />
        <Route path="help" element={<HelpPage />} />
        <Route path="faq" element={<FaqPage />} />
        <Route path="changelog" element={<ChangelogPage />} />
        <Route path="scan" element={<ScanPage />} />
        <Route path="trash" element={<TrashPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<Placeholder title="ページが見つかりません" />} />
      </Route>
    </Routes>
  );
}
