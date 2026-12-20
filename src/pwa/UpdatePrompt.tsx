import { useEffect } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useDataStore } from '../state/dataStore';
import { useNoticeStore } from '../state/notice';
import { isEmptyChange } from '../storage/changes';

const CHECK_INTERVAL_MS = 60 * 60 * 1000;

/**
 * 新しい版の確認と、更新（画面の下の通知）。
 * 新しい版が見つかっても、自動では切り替えない。「今すぐ更新」を押したときだけ、再読み込みする。
 */
export function UpdatePrompt() {
  const show = useNoticeStore((s) => s.show);
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      if (!reg) return;
      const check = () => { void reg.update().catch(() => undefined); };
      setInterval(check, CHECK_INTERVAL_MS); // 開いている間は、1時間ごとに確認
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); }); // 画面に戻ったときも確認
    },
  });

  useEffect(() => {
    if (!offlineReady) return;
    show('通信がなくても、アプリを起動できるようになりました。');
    setOfflineReady(false);
  }, [offlineReady, setOfflineReady, show]);

  if (!needRefresh) return null;

  const update = async () => {
    // 更新で再読み込みするので、保存できていない変更があれば、先に保存する
    await useDataStore.getState().flush();
    const unsaved = !isEmptyChange(useDataStore.getState().pending);
    if (unsaved && !window.confirm('保存できていない変更が残っています。更新すると、次回の起動時に、復旧の確認が出ます。更新しますか？')) return;
    await updateServiceWorker(true);
  };

  return (
    <div className="update-bar" role="status">
      <span>新しい版があります。</span>
      <button type="button" onClick={() => void update()}>今すぐ更新</button>
      <button type="button" className="link-button" onClick={() => setNeedRefresh(false)}>あとで</button>
    </div>
  );
}
