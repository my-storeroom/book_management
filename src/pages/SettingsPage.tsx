import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { RestoreDialog } from '../components/RestoreDialog';
import { parseBackup, type BackupFile } from '../domain/backup';
import { downloadBackup } from '../state/backup';
import { useDataStore } from '../state/dataStore';
import { APP_VERSION } from '../config';
import { readStartPage, START_PAGE_KEY, START_PAGES, type StartPage } from '../state/startPage';
import { useInstallState } from '../pwa/install';
import { checkTargets } from '../domain/newReleases';
import { AUTO_ADD_KEY, NEW_RELEASE_CHECK_KEY, settingOn, useNewReleases, type CheckStatus } from '../state/newReleases';
import { browserPermission, NOTIFY_KEY, notifyEnabled, sendTestNotification, type PermissionState } from '../state/notifications';
import { CONFIRM_OWNERSHIP_KEY, readConfirmOwnership } from '../state/registerStore';
import type { SheetFileInfo } from '../storage/google/api';
import type { Work } from '../domain/types';

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}年${p(d.getMonth() + 1)}月${p(d.getDate())}日 ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function SettingsPage() {
  const s = useDataStore();
  const [candidates, setCandidates] = useState<SheetFileInfo[] | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } finally { setBusy(false); }
  };

  const search = () => run(async () => {
    try { setCandidates(await s.listSheets()); }
    catch (e) { useDataStore.setState({ message: e instanceof Error ? e.message : '検索に失敗しました。' }); }
  });

  const addTestWork = () => {
    const now = new Date().toISOString();
    const work: Work = {
      id: crypto.randomUUID(), title: `テスト作品 ${formatDateTime(now)}`, titleKana: null,
      author: null, publisher: null, status: '不明', aliases: null, nextReleaseDate: null,
      nextReleaseVolume: null, releaseNote: null, note: null, coverUrl: null,
      releaseCheckedOn: null, mergedInto: null, createdAt: now, updatedAt: now, version: 1, deletedAt: null,
    };
    s.edit('works', [work]);
  };

  const editTestWork = () => {
    const latest = [...s.snapshot.works].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    if (!latest) return;
    const stamp = new Date().toLocaleTimeString('ja-JP', { hour12: false });
    const base = latest.title.replace(/（更新 [^）]*）$/, '');
    s.edit('works', [{ ...latest, title: `${base}（更新 ${stamp}）` }]);
  };

  const confirmOwnership = s.snapshot.settings.find((x) => x.key === CONFIRM_OWNERSHIP_KEY)?.value !== 'OFF';
  const toggleConfirmOwnership = () => {
    const next = readConfirmOwnership() ? 'OFF' : 'ON';
    s.edit('settings', [{ key: CONFIRM_OWNERSHIP_KEY, value: next, updatedAt: new Date().toISOString() }]);
  };

  const [permission, setPermission] = useState<PermissionState>(browserPermission());
  const notifyOn = s.snapshot.settings.find((x) => x.key === NOTIFY_KEY)?.value !== 'OFF';
  const toggleNotify = () => {
    const next = notifyEnabled() ? 'OFF' : 'ON';
    s.edit('settings', [{ key: NOTIFY_KEY, value: next, updatedAt: new Date().toISOString() }]);
  };
  const askPermission = async () => {
    if (typeof Notification === 'undefined') return;
    setPermission((await Notification.requestPermission()) as PermissionState);
  };
  const install = useInstallState();
  const nr = useNewReleases();
  const checkOn = settingOn(NEW_RELEASE_CHECK_KEY, true);
  const autoAdd = settingOn(AUTO_ADD_KEY, false);
  const statusText: Record<CheckStatus, string> = {
    none: '新刊なし', found: '新刊あり', timeout: '時間切れ', network: '通信エラー', rate: 'アクセス制限', parse: '読み取りエラー',
  };
  const checkTime = (iso: string) => {
    const d = new Date(iso);
    const p2 = (n: number) => String(n).padStart(2, '0');
    return `${d.getMonth() + 1}/${d.getDate()} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
  };
  // 新刊チェックで確認する作品を、選ぶ
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const targetWorks = checkTargets(s.snapshot);
  const pickWhere = (pred: (id: string) => boolean) => setPicked(new Set(targetWorks.filter((w) => pred(w.id)).map((w) => w.id)));
  const togglePicked = (id: string) =>
    setPicked((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const failed = (id: string) => {
    const st = nr.results[id]?.status;
    return st !== undefined && st !== 'none' && st !== 'found';
  };
  const toggleSetting = (key: string, current: boolean) =>
    s.edit('settings', [{ key, value: current ? 'OFF' : 'ON', updatedAt: new Date().toISOString() }]);
  const [testResult, setTestResult] = useState<string | null>(null);
  const runTestNotification = async () => {
    setTestResult((await sendTestNotification()) ? 'テスト通知を送りました。通知が見えるか、確認してください。' : '通知を送れませんでした。ブラウザの通知を許可しているか、確認してください。');
  };
  const permissionText: Record<PermissionState, string> = {
    granted: '許可済み', denied: '拒否されています（ブラウザの設定で変更してください）', default: '未許可', unsupported: 'このブラウザでは使えません（アプリ内の通知になります）',
  };

  const startPage = readStartPage(s.snapshot);
  const changeStartPage = (v: StartPage) =>
    s.edit('settings', [{ key: START_PAGE_KEY, value: v, updatedAt: new Date().toISOString() }]);

  const fileRef = useRef<HTMLInputElement>(null);
  const [restore, setRestore] = useState<{ backup: BackupFile; counts: { works: number; books: number } } | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const pickBackup = async (file: File | undefined) => {
    setRestoreError(null);
    if (!file) return;
    const parsed = parseBackup(await file.text());
    if (parsed.ok) setRestore({ backup: parsed.backup, counts: parsed.counts });
    else setRestoreError(parsed.message);
    if (fileRef.current) fileRef.current.value = ''; // 同じファイルを、続けて選べるように
  };

  const disabled = busy || s.phase === 'loading';

  return (
    <div>
      <h1 className="page-title">設定</h1>

      <section className="panel">
        <h2 className="panel-title">データ管理</h2>
        <p className="panel-text">
          保存先：
          {s.phase === 'noTarget' && '未設定'}
          {s.phase === 'needsAuth' && '設定済み（再接続が必要）'}
          {s.phase === 'loading' && '読み込み中…'}
          {s.phase === 'ready' && 'Google スプレッドシート（接続済み）'}
          {s.phase === 'error' && '設定済み（読み込みに失敗）'}
        </p>
        {s.message && <p className="panel-error">{s.message}</p>}

        {s.phase === 'ready' && (
          <p className="panel-text">作品 {s.snapshot.works.length} 件 ／ 書籍 {s.snapshot.books.length} 冊</p>
        )}

        <div className="button-row">
          {s.phase === 'noTarget' && (
            <>
              <button type="button" disabled={disabled} onClick={() => void run(s.createSheet)}>
                Googleに接続して新しいシートを作る
              </button>
              <button type="button" disabled={disabled} onClick={() => void search()}>
                作成済みのシートを探す
              </button>
            </>
          )}
          {(s.phase === 'needsAuth' || s.phase === 'error') && (
            <button type="button" disabled={disabled} onClick={() => void run(s.signIn)}>
              Googleに再接続
            </button>
          )}
          {s.phase === 'ready' && (
            <button type="button" disabled={disabled} onClick={() => void run(s.reload)}>
              保存先から読み込み直す
            </button>
          )}
          {s.phase !== 'noTarget' && (
            <button
              type="button"
              className="danger"
              disabled={disabled}
              onClick={() => {
                if (window.confirm('この端末の保存先の設定を解除します。スプレッドシート自体は削除されません。よろしいですか？')) {
                  s.disconnect();
                  setCandidates(null);
                }
              }}
            >
              保存先の設定を解除
            </button>
          )}
        </div>

        {candidates && (
          <div className="candidates">
            {candidates.length === 0 && <p className="panel-text">見つかりませんでした。新しく作成してください。</p>}
            {candidates.map((c) => (
              <button
                key={c.id}
                type="button"
                className="candidate"
                disabled={disabled}
                onClick={() => void run(async () => { await s.chooseSheet(c.id); setCandidates(null); })}
              >
                {c.name}（最終更新 {formatDateTime(c.modifiedTime)}）を使う
              </button>
            ))}
          </div>
        )}

        {s.phase === 'ready' && (
          <p className="panel-text"><Link to="/history">操作履歴（統合・分割・移動の取り消し）</Link></p>
        )}

        {s.saveStatus === 'conflict' && (
          <div className="panel-conflict">
            <p>他の端末で先に更新されたデータがあり、保存を止めています（{s.conflicts.length}件）。</p>
            <button
              type="button"
              className="danger"
              onClick={() => {
                if (window.confirm('この端末の未保存の変更を破棄して、保存先の内容を読み込み直します。よろしいですか？')) {
                  void s.discardLocalAndReload();
                }
              }}
            >
              未保存の変更を破棄して読み込み直す
            </button>
          </div>
        )}
      </section>

      {s.phase === 'ready' && (
        <section className="panel">
          <h2 className="panel-title">起動時の画面</h2>
          <label className="field">
            <span>初期画面</span>
            <select value={startPage} onChange={(e) => changeStartPage(e.target.value as StartPage)}>
              {(Object.keys(START_PAGES) as StartPage[]).map((k) => <option key={k} value={k}>{START_PAGES[k].label}</option>)}
            </select>
          </label>
          <p className="panel-text">保存先を読み込めたあと、この画面へ自動で移動します。読み込めていないときは、必ず設定画面から始まります。</p>
        </section>
      )}

      {s.phase === 'ready' && (
        <section className="panel">
          <h2 className="panel-title">バックアップ・復元</h2>
          <p className="panel-text">バックアップは自動では作られません。必要なときに、ここからダウンロードしてください。</p>
          <div className="button-row">
            <button type="button" onClick={downloadBackup}>バックアップをダウンロード</button>
            <button type="button" className="secondary" onClick={() => fileRef.current?.click()}>バックアップから復元</button>
          </div>
          <input ref={fileRef} type="file" accept=".json,application/json" className="visually-hidden" onChange={(e) => void pickBackup(e.target.files?.[0])} />
          {restoreError && <p className="panel-error">{restoreError}</p>}
        </section>
      )}

      {s.phase === 'ready' && (
        <section className="panel">
          <h2 className="panel-title">登録設定</h2>
          <label className="check-row">
            <input type="checkbox" checked={confirmOwnership} onChange={toggleConfirmOwnership} />
            <span>登録済みで未所有の本を読み取ったとき、所有に変更する前に確認する</span>
          </label>
          <p className="panel-text">オフにすると、取得した情報に違いがない場合は、確認せずに所有へ変更します。</p>
        </section>
      )}

      {s.phase === 'ready' && (
        <section className="panel">
          <h2 className="panel-title">新刊チェック</h2>
          <label className="check-row">
            <input type="checkbox" checked={checkOn} onChange={() => toggleSetting(NEW_RELEASE_CHECK_KEY, checkOn)} />
            <span>アプリを開いたときに、登録タイトルの新刊を確認する</span>
          </label>
          <label className="check-row">
            <input type="checkbox" checked={autoAdd} onChange={() => toggleSetting(AUTO_ADD_KEY, autoAdd)} />
            <span>見つかった新刊を、確認せずに、未所有の本として自動で追加する</span>
          </label>
          <p className="panel-text">
            対象は、ステータスが「継続中」「休載・休刊」「不明」の作品です。作品名で国会図書館のデータを検索し、登録済みの最大の巻より新しい巻や、未来の日付の本を探します。1回の起動で確認するのは数作品までで、同じ作品は1日に1回程度です。アプリを閉じている間は確認できません。データベースへの掲載は、発売の少し前になることがあります。
          </p>
          <div className="button-row">
            <button type="button" className="secondary" disabled={nr.running} onClick={() => void nr.run(true)}>
              {nr.running && nr.progress ? `確認中…（${nr.progress.done}/${nr.progress.total}）` : '今すぐ新刊をチェック'}
            </button>
          </div>
          {nr.message && <p className="panel-text">{nr.message}</p>}
          <details className="control-details">
            <summary>作品を選んで確認／作品ごとの確認の結果</summary>
            <p className="panel-text">チェックを入れた作品だけを、確認できます（前回の確認から間隔が空いていなくても、確認します）。</p>
            <div className="button-row chip-row">
              <button type="button" className="secondary" onClick={() => pickWhere(failed)}>失敗したものを選ぶ</button>
              <button type="button" className="secondary" onClick={() => pickWhere((id) => !nr.results[id])}>未確認を選ぶ</button>
              <button type="button" className="secondary" onClick={() => pickWhere(() => true)}>すべて選ぶ</button>
              <button type="button" className="link-button" onClick={() => setPicked(new Set())}>選択を解除</button>
            </div>
            <div className="button-row">
              <button type="button" disabled={nr.running || picked.size === 0} onClick={() => void nr.run(true, [...picked])}>
                選んだ{picked.size}作品を確認
              </button>
            </div>
            <ul className="result-list">
              {targetWorks.map((w) => {
                const r = nr.results[w.id];
                return (
                  <li key={w.id}>
                    <label className="result-pick">
                      <input type="checkbox" checked={picked.has(w.id)} onChange={() => togglePicked(w.id)} />
                      <span className="result-title">{w.title}</span>
                    </label>
                    <span className={r && (r.status === 'none' || r.status === 'found') ? 'result-ok' : 'result-ng'}>
                      {r ? `${statusText[r.status]}${r.status === 'found' ? `（${r.found}件）` : ''}　${checkTime(r.at)}` : '未確認'}
                    </span>
                  </li>
                );
              })}
            </ul>
          </details>
        </section>
      )}

      {s.phase === 'ready' && (
        <section className="panel">
          <h2 className="panel-title">発売情報・通知</h2>
          <label className="check-row">
            <input type="checkbox" checked={notifyOn} onChange={toggleNotify} />
            <span>発売予定の通知を受け取る（発売日の7日前・1日前・当日）</span>
          </label>
          <p className="panel-text">対象は、未所有の書籍と、作品の次回発売予定日です。通知は、<strong>アプリを開いたときに</strong>判定します。アプリを閉じている間は届かないので、発売日を逃さないよう、定期的に開いてください。</p>
          <p className="panel-text">ブラウザ通知：{permissionText[permission]}</p>
          <div className="button-row">
            {permission === 'default' && (
              <button type="button" className="secondary" onClick={() => void askPermission()}>ブラウザ通知を許可する</button>
            )}
            {permission === 'granted' && (
              <button type="button" className="secondary" onClick={() => void runTestNotification()}>テスト通知を送る</button>
            )}
          </div>
          {testResult && <p className="panel-text">{testResult}</p>}
        </section>
      )}

      {s.phase === 'ready' && (
        <section className="panel">
          <h2 className="panel-title">動作確認（開発用・後で削除）</h2>
          <p className="panel-text">
            「追加」でテスト用の作品を1件作り、「更新」で最新の作品のタイトルを書き換えます。どちらも数秒後に自動保存されます。競合の確認にも使えます。
          </p>
          <div className="button-row">
            <button type="button" onClick={addTestWork}>テスト用の作品を1件追加</button>
            <button type="button" className="secondary" onClick={editTestWork} disabled={s.snapshot.works.length === 0}>
              最新の作品のタイトルを更新
            </button>
          </div>
        </section>
      )}
      <section className="panel">
        <h2 className="panel-title">アプリとして使う</h2>
        {install.installed ? (
          <p className="panel-text">ホーム画面のアプリとして、使っています。</p>
        ) : install.canPrompt ? (
          <div className="button-row">
            <button type="button" onClick={() => void install.prompt()}>ホーム画面に追加</button>
          </div>
        ) : (
          <p className="panel-text">Chromeのメニュー（右上の︙）から、「ホーム画面に追加」または「アプリをインストール」を選ぶと、アプリのように使えます。</p>
        )}
        <p className="panel-text">一度読み込んだあとは、通信がなくても、アプリを起動できます。</p>
      </section>

      <section className="panel">
        <h2 className="panel-title">アプリ情報</h2>
        <p className="panel-text">Ver.{APP_VERSION}　<Link to="/changelog">更新履歴</Link></p>
      </section>

      {restore && <RestoreDialog backup={restore.backup} counts={restore.counts} onClose={() => setRestore(null)} />}
    </div>
  );
}
