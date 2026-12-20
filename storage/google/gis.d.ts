// Google Identity Services（トークン方式）の最小限の型定義
declare namespace google.accounts.oauth2 {
  interface TokenResponse {
    access_token: string;
    expires_in: string | number;
    error?: string;
    error_description?: string;
  }
  interface TokenClient {
    requestAccessToken(overrideConfig?: { prompt?: string }): void;
  }
  function initTokenClient(config: {
    client_id: string;
    scope: string;
    callback: (response: TokenResponse) => void;
    error_callback?: (error: { type: string; message?: string }) => void;
  }): TokenClient;
  function revoke(accessToken: string, done?: () => void): void;
}
