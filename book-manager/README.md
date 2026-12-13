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
- `src/storage/` 保存層のインターフェース（Google Sheets / Excel の実装は今後追加）
- `src/styles/`  通常のCSS（Tailwind等は使わない）

## 次の作業（フェーズ1：基盤）

Google Sheets 実装、自動保存と状態表示、IndexedDB（Dexie）への一時保存、競合検知。
