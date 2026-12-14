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

let token: { value: string; expiresAt: number } | null = null;

export function hasValidToken(): boolean {
  return token !== null && Date.now() < token.expiresAt - 60_000;
}

/**
 * アクセストークンを返す。
 * interactive=true：必要ならポップアップで同意・ログインを求める（ボタン操作から呼ぶこと）。
 * interactive=false：画面を出さずに取得を試み、できなければ AuthError('silent')。
 */
export async function getAccessToken(interactive: boolean): Promise<string> {
  if (token !== null && hasValidToken()) return token.value;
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
        token = { value: res.access_token, expiresAt: Date.now() + Number(res.expires_in) * 1000 };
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
  token = null;
}
