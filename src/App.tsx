import { useEffect } from 'react';
import { NavLink, Outlet, Route, Routes } from 'react-router-dom';
import { ConflictDialog } from './components/ConflictDialog';
import { NoticeBar } from './components/NoticeBar';
import { NotifyCard } from './components/NotifyCard';
import { RecoveryDialog } from './components/RecoveryDialog';
import { SaveStatusBadge } from './components/SaveStatusBadge';
import { HistoryPage } from './pages/HistoryPage';
import { HomePage } from './pages/HomePage';
import { MergePage } from './pages/MergePage';
import { ScanPage } from './pages/ScanPage';
import { WorkDetailPage } from './pages/WorkDetailPage';
import { WorkEditPage } from './pages/WorkEditPage';
import { WorksPage } from './pages/WorksPage';
import { useDataStore } from './state/dataStore';
import { runNotifications } from './state/notifications';
import { SettingsPage } from './pages/SettingsPage';
import { SplitPage } from './pages/SplitPage';
import { TrashPage } from './pages/TrashPage';

const NAV_ITEMS = [
  { to: '/', label: 'ホーム', end: true },
  { to: '/works', label: '作品一覧', end: false },
  { to: '/scan', label: '登録', end: false },
  { to: '/trash', label: 'ゴミ箱', end: false },
  { to: '/settings', label: '設定', end: false },
];

function Layout() {
  const phase = useDataStore((s) => s.phase);
  const recovery = useDataStore((s) => s.recovery);
  const targetId = useDataStore((s) => s.targetId);
  // アプリを開いたときに、通知する発売予定を判定する（読み込みと、復旧の確認が終わってから）
  useEffect(() => {
    if (phase === 'ready' && !recovery) void runNotifications();
  }, [phase, recovery, targetId]);

  return (
    <div className="app">
      <nav className="nav" aria-label="メインメニュー">
        {NAV_ITEMS.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.end} className="nav-link">
            {item.label}
          </NavLink>
        ))}
      </nav>
      <main className="main">
        <div className="statusbar">
          <SaveStatusBadge />
        </div>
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
        <Route path="scan" element={<ScanPage />} />
        <Route path="trash" element={<TrashPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<Placeholder title="ページが見つかりません" />} />
      </Route>
    </Routes>
  );
}
