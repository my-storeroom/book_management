# 本管理アプリ

個人向けの本管理Webアプリ（作品 → 書籍）。仕様書初稿1.0とシート定義書（案）に基づく。

## 開発

```
npm install
npm run dev     # 開発サーバー
npm test        # ドメイン層のテスト
npm run build   # 型チェック + 本番ビルド
```

## GitHub Pages で公開する

1. GitHub にリポジトリを作り、このフォルダを `main` に push する。
2. リポジトリの Settings → Pages → Source を **GitHub Actions** にする。
3. push すると `.github/workflows/deploy.yml` が走り、公開される。

URLは `https://<ユーザー名>.github.io/<リポジトリ名>/#/` の形になる（HashRouter のため `#/` が付く）。

## 構成

- `src/domain/`  型・シート定義・冊数計算・巻数抽出（画面や保存先に依存しない純TypeScript）
- `src/storage/` 保存層。`StorageAdapter` のインターフェースと、Google Sheets 実装（`google/`）
- `src/state/`   データの状態管理（Zustand）。編集 → 1.5秒後に自動保存、保存状態の管理
- `src/styles/`  通常のCSS（Tailwind等は使わない）

## Google Sheets 連携（フェーズ1）

- 認証：Google Identity Services（トークン方式）。スコープは `drive.file`（このアプリが作ったシートだけ）。
- 初回：設定画面で「Googleに接続して新しいシートを作る」。以降は保存先のIDをブラウザに保存し、起動時に自動で探しに行く。
- 別の端末：設定画面の「作成済みのシートを探す」で、同じ Google アカウントのシートを選ぶ。
- 競合検知：作品・書籍は行ごとの「版数」で判定。他の端末が先に更新した行があれば保存を止める。
- ローカルでの動作確認：`npm run dev` → `http://localhost:5173/`（Google Cloud に登録済みの生成元）。

## オフライン・復旧（フェーズ1）

- 読み込んだ内容と未保存の変更を、ブラウザ内（IndexedDB / Dexie）に保存する。
- 保存先に接続できない場合は、前回読み込んだ内容を表示し、編集もできる（「オフライン」表示）。
- 通信が戻ると、変更があれば自動で保存し、なければ保存先の最新を読み込み直す。
- 保存が終わらないままブラウザを閉じた場合、次回起動時に「復旧して保存する」か「破棄する」かを確認する。
- 注意：アプリ本体（HTML/JS）をオフラインで開き直す機能は、フェーズ6のPWA対応で追加する。

## 次の作業

- 競合の解決画面（変更箇所の比較と採用の選択）
- フェーズ2：バーコード登録
