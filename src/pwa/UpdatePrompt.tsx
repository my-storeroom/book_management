import { useEffect } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useDataStore } from '../state/dataStore';
import { useNoticeStore } from '../state/notice';
import { isEmptyChange } from '../storage/changes';

/**
 * 新しい版の通知と、更新。新しい版の確認は、アプリを開いたときだけ行う（通信量を抑えるため）。
 * 新しい版が見つかっても、自動では切り替えない。「今すぐ更新」を押したときだけ、再読み込みする。
 */
export function UpdatePrompt() {
  const show = useNoticeStore((s) => s.show);
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW(); // 新しい版の確認は、アプリを開いたときだけ（ブラウザが行う）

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
