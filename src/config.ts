// クライアントIDは公開されても問題ない値（クライアントシークレットは使わない）。
export const GOOGLE_CLIENT_ID =
  '480922444273-3t7qip43f50eirqelcbk8kcvn7uirv1f.apps.googleusercontent.com';

// アプリが作成した・開いたファイルだけを扱う権限。
export const GOOGLE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

export const SHEET_FILE_NAME = '本管理データ';
export const SPREADSHEET_ID_KEY = 'bm.spreadsheetId';

/** アプリのバージョン。設定画面の下部に表示し、更新履歴と対応させる */
export const APP_VERSION = '1.3.0';
