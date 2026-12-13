import { NavLink, Outlet, Route, Routes } from 'react-router-dom';

const NAV_ITEMS = [
  { to: '/', label: 'ホーム', end: true },
  { to: '/works', label: '作品一覧', end: false },
  { to: '/scan', label: '登録', end: false },
  { to: '/trash', label: 'ゴミ箱', end: false },
  { to: '/settings', label: '設定', end: false },
];

function Layout() {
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
        <Outlet />
      </main>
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
        <Route index element={<Placeholder title="ホーム" />} />
        <Route path="works" element={<Placeholder title="作品一覧" />} />
        <Route path="works/:workId" element={<Placeholder title="作品詳細" />} />
        <Route path="scan" element={<Placeholder title="バーコード登録" />} />
        <Route path="trash" element={<Placeholder title="ゴミ箱" />} />
        <Route path="settings" element={<Placeholder title="設定" />} />
        <Route path="*" element={<Placeholder title="ページが見つかりません" />} />
      </Route>
    </Routes>
  );
}
