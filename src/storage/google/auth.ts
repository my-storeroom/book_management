import { GOOGLE_CLIENT_ID, GOOGLE_SCOPE } from '../../config';

export type AuthErrorCode = 'network' | 'denied' | 'popup' | 'silent';

export class AuthError extends Error {
  readonly code: AuthErrorCode;
  constructor(code: AuthErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

let scriptPromise: Promise<void> | null = null;

export function preloadGis(): Promise<void> {
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise<void>((resolve, reject) => {
    if (typeof google !== 'undefined' && google.accounts?.oauth2) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      scriptPromise = null;
      reject(new AuthError('network', 'Googleのログイン機能を読み込めませんでした。通信状況を確認してください。'));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

interface StoredToken { value: string; expiresAt: number }

const TOKEN_KEY = 'bm.token';

/**
 * アクセストークン（有効期間は約1時間）は、ブラウザにも保存する。
 * 再読み込みのたびに接続が切れないようにするため。解除したときは消す。
 */
function loadStoredToken(): StoredToken | null {
  try {
    const raw = JSON.parse(localStorage.getItem(TOKEN_KEY) ?? 'null') as Partial<StoredToken> | null;
    if (raw && typeof raw.value === 'string' && typeof raw.expiresAt === 'number') return { value: raw.value, expiresAt: raw.expiresAt };
  } catch { /* 無視 */ }
  return null;
}

let token: StoredToken | null = loadStoredToken();

function setToken(next: StoredToken | null): void {
  token = next;
  try {
    if (next) localStorage.setItem(TOKEN_KEY, JSON.stringify(next));
    else localStorage.removeItem(TOKEN_KEY);
  } catch { /* 無視 */ }
}

export function hasValidToken(): boolean {
  return token !== null && Date.now() < token.expiresAt - 60_000;
}

/** トークンの期限までの残り時間（ミリ秒）。トークンがなければ null */
export function tokenRemainingMs(): number | null {
  return token ? token.expiresAt - Date.now() : null;
}

/**
 * アクセストークンを返す。
 * interactive=true：必要ならポップアップで同意・ログインを求める（ボタン操作から呼ぶこと）。
 * interactive=false：画面を出さずに取得を試み、できなければ AuthError('silent')。
 */
export async function getAccessToken(interactive: boolean): Promise<string> {
  if (token !== null && hasValidToken()) return token.value;
  // 別のタブやアプリを見ている間に、Googleのログイン画面が開いてしまわないように、
  // 画面を出さない更新は、このアプリを見ているときだけ試す
  if (!interactive && typeof document !== 'undefined' && document.hidden) {
    throw new AuthError('silent', '再接続が必要です。');
  }
  await preloadGis();

  return new Promise<string>((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: GOOGLE_SCOPE,
      callback: (res) => {
        if (res.error || !res.access_token) {
          reject(
            new AuthError(
              interactive ? 'denied' : 'silent',
              interactive ? 'Googleアカウントの許可が得られませんでした。' : '再接続が必要です。',
            ),
          );
          return;
        }
        setToken({ value: res.access_token, expiresAt: Date.now() + Number(res.expires_in) * 1000 });
        resolve(res.access_token);
      },
      error_callback: (err) => {
        const closed = err.type === 'popup_closed';
        reject(
          new AuthError(
            interactive ? (closed ? 'denied' : 'popup') : 'silent',
            interactive
              ? closed
                ? 'ログインのウィンドウが閉じられました。'
                : 'ログインのウィンドウを開けませんでした。ポップアップのブロックを解除してください。'
              : '再接続が必要です。',
          ),
        );
      },
    });
    client.requestAccessToken({ prompt: interactive ? '' : 'none' });
  });
}

export function clearToken(): void {
  setToken(null);
}
