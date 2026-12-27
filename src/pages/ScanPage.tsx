import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { normalizeIsbn } from '../domain/isbn';
import { compareWorks } from '../domain/workSort';
import { describeTarget, findExistingByIsbn } from '../domain/registration';
import type { OwnState } from '../domain/types';
import { DuplicateDialog } from '../components/DuplicateDialog';
import { startScanner, ScannerError, type ScannerHandle } from '../services/scanner';
import { useDataStore } from '../state/dataStore';
import { ISBN_ERROR_MESSAGES, useRegisterStore, type ItemState } from '../state/registerStore';

const SAME_CODE_INTERVAL_MS = 3000;

function CameraPanel({ onFeedback }: { onFeedback: (m: string) => void }) {
  const addIsbn = useRegisterStore((s) => s.addIsbn);
  const videoRef = useRef<HTMLVideoElement>(null);
  const handleRef = useRef<ScannerHandle | null>(null);
  const lastRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const [on, setOn] = useState(false);
  const [paused, setPaused] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stop = useCallback(() => {
    handleRef.current?.stop();
    handleRef.current = null;
    setOn(false);
    setPaused(false);
  }, []);

  useEffect(() => stop, [stop]); // 画面を離れたらカメラを止める

  const onCode = useCallback((raw: string) => {
    const now = Date.now();
    if (lastRef.current.code === raw && now - lastRef.current.at < SAME_CODE_INTERVAL_MS) return;
    lastRef.current = { code: raw, at: now };
    const r = addIsbn(raw);
    if (r === 'added') {
      navigator.vibrate?.(60);
      onFeedback(`読み取りました：${raw}`);
    } else if (r === 'duplicate') {
      onFeedback(`すでにリストにあります：${raw}`);
    } else if (r === 'not-book') {
      onFeedback('書籍のバーコード（978または979で始まる段）を読み取ってください。');
    }
    // 読み間違い（invalid）は無視して、読み取りを続ける
  }, [addIsbn, onFeedback]);

  const start = async () => {
    if (!videoRef.current) return;
    setError(null);
    try {
      handleRef.current = await startScanner(videoRef.current, onCode);
      setOn(true);
    } catch (e) {
      setError(e instanceof ScannerError ? e.message : 'カメラを起動できませんでした。');
    }
  };

  return (
    <section className="panel">
      <h2 className="panel-title">バーコードを読み取る</h2>
      <div className={`scan-frame${on ? '' : ' scan-frame-off'}`}>
        <video ref={videoRef} className="scan-video" playsInline muted />
        {!on && <p className="scan-hint">カメラは停止中です</p>}
      </div>
      {error && <p className="panel-error">{error}</p>}
      <div className="button-row">
        {!on ? (
          <button type="button" onClick={() => void start()}>カメラを起動</button>
        ) : (
          <>
            <button
              type="button"
              className="secondary"
              onClick={() => { if (paused) handleRef.current?.resume(); else handleRef.current?.pause(); setPaused(!paused); }}
            >
              {paused ? '読み取りを再開' : '一時停止'}
            </button>
            <button type="button" className="secondary" onClick={stop}>カメラを停止</button>
          </>
        )}
      </div>
      <p className="panel-text">本の裏表紙にある、978または979で始まるバーコードを写してください。続けて何冊でも読み取れます。</p>
    </section>
  );
}

function ItemCard({ item }: { item: ItemState }) {
  const update = useRegisterStore((s) => s.update);
  const remove = useRegisterStore((s) => s.remove);
  const others = useRegisterStore((s) => s.items);
  const snapshot = useDataStore((s) => s.snapshot);
  const [isbnText, setIsbnText] = useState(item.isbn ?? '');
  const [isbnError, setIsbnError] = useState<string | null>(null);

  // 取得が終わったときなど、ISBNが外から変わった場合は入力欄に合わせる
  useEffect(() => { setIsbnText(item.isbn ?? ''); }, [item.isbn]);

  const commitIsbn = () => {
    if (isbnText.trim() === '') { setIsbnError(null); if (item.isbn !== null) update(item.id, { isbn: null }); return; }
    const n = normalizeIsbn(isbnText);
    if (!n.ok) { setIsbnError(ISBN_ERROR_MESSAGES[n.reason]); return; }
    if (others.some((o) => o.id !== item.id && o.isbn === n.isbn13)) { setIsbnError('同じISBNがリストにあります。'); return; }
    setIsbnError(null);
    setIsbnText(n.isbn13);
    if (n.isbn13 !== item.isbn) update(item.id, { isbn: n.isbn13 });
  };
  const works = snapshot.works.filter((w) => !w.deletedAt && !w.mergedInto).sort(compareWorks);
  const target = describeTarget(item, snapshot);
  const existing = findExistingByIsbn(snapshot, item.isbn);
  const choice = item.workChoice;
  const selectValue = choice.mode === 'existing' ? choice.workId : choice.mode;

  const statusText = {
    loading: '書籍情報を取得中…',
    done: '',
    notfound: '書籍情報が見つかりませんでした。タイトルを入力してください。',
    error: '書籍情報を取得できませんでした（通信エラー）。ISBNだけでも登録できます。',
  }[item.status];

  return (
    <section className="item-card">
      <div className="item-head">
        <strong className="item-isbn">{item.isbn ? `ISBN ${item.isbn}` : 'ISBNなし'}</strong>
        <button type="button" className="link-button" onClick={() => remove(item.id)}>削除</button>
      </div>
      {statusText && <p className={item.status === 'loading' ? 'panel-text' : 'panel-error'}>{statusText}</p>}
      {existing && <p className="item-badge">登録済みの本です（登録時に確認します）</p>}

      <label className="field">
        <span>ISBN（任意）</span>
        <input inputMode="numeric" value={isbnText} onChange={(e) => setIsbnText(e.target.value)} onBlur={commitIsbn} />
      </label>
      {isbnError && <p className="panel-error">{isbnError}</p>}
      <label className="field">
        <span>書籍タイトル（必須）</span>
        <input value={item.title} onChange={(e) => update(item.id, { title: e.target.value })} />
      </label>
      <div className="field-row">
        <label className="field">
          <span>巻数・巻名</span>
          <input value={item.volumeLabel ?? ''} onChange={(e) => update(item.id, { volumeLabel: e.target.value || null })} />
        </label>
        <label className="field">
          <span>発売日</span>
          <input type="date" value={item.releaseDate ?? ''} onChange={(e) => update(item.id, { releaseDate: e.target.value || null })} />
        </label>
      </div>
      <div className="field-row">
        <label className="field">
          <span>所有状態</span>
          <select value={item.ownState} onChange={(e) => update(item.id, { ownState: e.target.value as OwnState })}>
            <option value="所有">所有</option>
            <option value="未所有">未所有</option>
          </select>
        </label>
        <label className="field">
          <span>登録先の作品</span>
          <select
            value={selectValue}
            onChange={(e) => {
              const v = e.target.value;
              if (v === 'auto') update(item.id, { workChoice: { mode: 'auto' } });
              else if (v === 'new') update(item.id, { workChoice: { mode: 'new', title: target.title } });
              else update(item.id, { workChoice: { mode: 'existing', workId: v } });
            }}
          >
            <option value="auto">自動判定</option>
            <option value="new">新規作品として登録</option>
            {works.map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}
          </select>
        </label>
      </div>
      {choice.mode === 'new' && (
        <label className="field">
          <span>新規作品の名前</span>
          <input value={choice.title} onChange={(e) => update(item.id, { workChoice: { mode: 'new', title: e.target.value } })} />
        </label>
      )}
      <label className="field">
        <span>メモ</span>
        <input value={item.note ?? ''} onChange={(e) => update(item.id, { note: e.target.value || null })} />
      </label>
      <p className="panel-text">
        登録先：「{target.title || '-'}」（{target.isNew ? '新規作品' : '既存の作品'}）
      </p>
      {item.tried.length > 0 && (
        <p className="item-sources">
          取得元：{item.tried.map((t) => `${t.source} ${t.ok ? '○' : `×(${t.error})`}`).join(' ／ ')}
        </p>
      )}
    </section>
  );
}

export function ScanPage() {
  const phase = useDataStore((s) => s.phase);
  const snapshot = useDataStore((s) => s.snapshot);
  const { items, registering, result, addIsbn, addBlank, clear, startRegister, commit, dismissResult } = useRegisterStore();
  const [manualIsbn, setManualIsbn] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  // 登録の確認：同じISBNの扱いが未決定の本があれば、1冊ずつ尋ねる。なければ登録する
  const queue = registering ? items.filter((i) => findExistingByIsbn(snapshot, i.isbn) && !i.dupDecision) : [];
  useEffect(() => {
    if (registering && queue.length === 0) commit();
  }, [registering, queue.length, commit]);
  const current = queue[0];
  const currentExisting = current ? findExistingByIsbn(snapshot, current.isbn) : undefined;

  if (phase !== 'ready') {
    return (
      <div>
        <h1 className="page-title">バーコード登録</h1>
        <p className="panel-text">登録するには、先に保存先に接続してください。</p>
        <Link to="/settings">設定へ</Link>
      </div>
    );
  }

  const loading = items.some((i) => i.status === 'loading');
  const emptyTitle = items.some((i) => !i.title.trim());
  const canRegister = items.length > 0 && !loading && !emptyTitle && !registering;

  const submitManual = () => {
    const r = addIsbn(manualIsbn);
    if (r === 'added') { setManualIsbn(''); setFeedback(null); }
    else if (r === 'duplicate') setFeedback('すでにリストにあります。');
    else setFeedback(ISBN_ERROR_MESSAGES[r]);
  };

  return (
    <div>
      <h1 className="page-title">バーコード登録</h1>

      {result && (
        <div className="panel panel-success" role="status">
          <p className="panel-text">{result}</p>
          <button type="button" className="link-button" onClick={dismissResult}>閉じる</button>
        </div>
      )}

      <CameraPanel onFeedback={setFeedback} />
      {feedback && <p className="scan-feedback" role="status">{feedback}</p>}

      <section className="panel">
        <h2 className="panel-title">ISBNを入力して追加</h2>
        <div className="manual-row">
          <input
            inputMode="numeric"
            placeholder="978から始まる13桁（ハイフンは任意）"
            value={manualIsbn}
            onChange={(e) => setManualIsbn(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') submitManual(); }}
          />
          <button type="button" onClick={submitManual}>追加</button>
        </div>
        <div className="button-row">
          <button type="button" className="secondary" onClick={addBlank}>ISBNなしで手動追加</button>
        </div>
      </section>

      <section>
        <h2 className="panel-title">登録するリスト（{items.length}冊）</h2>
        {items.length === 0 && <p className="panel-text">読み取った本がここに並びます。</p>}
        {items.map((i) => <ItemCard key={i.id} item={i} />)}
        {items.length > 0 && (
          <div className="button-row list-footer">
            <button type="button" disabled={!canRegister} onClick={startRegister}>{items.length}冊をまとめて登録</button>
            <button
              type="button"
              className="danger"
              onClick={() => { if (window.confirm('リストの内容をすべて消します。よろしいですか？')) clear(); }}
            >
              リストを空にする
            </button>
          </div>
        )}
        {loading && <p className="panel-text">書籍情報の取得が終わると登録できます。</p>}
        {emptyTitle && !loading && <p className="panel-error">書籍タイトルが空の項目があります。</p>}
      </section>

      {current && currentExisting && <DuplicateDialog key={current.id} item={current} existing={currentExisting} />}
    </div>
  );
}
