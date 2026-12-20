import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// GitHub Pages ではリポジトリ名がパスに入るため、デプロイ時に BASE_PATH を渡す。
const base = process.env.BASE_PATH ?? '/';

export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      // 新しい版は、自動では切り替えず、画面で知らせて、押したときに更新する（編集中の画面を勝手に再読み込みしない）
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        name: '本管理',
        short_name: '本管理',
        description: '所有している本と、発売予定の本を管理するアプリ',
        lang: 'ja',
        start_url: base,
        scope: base,
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#2f5d8a',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // アプリ本体（画面・画像）を保存して、通信がなくても起動できるようにする。Google や書籍情報のAPIは保存しない
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webmanifest}'],
        cleanupOutdatedCaches: true,
        importScripts: ['sw-extra.js'],
      },
    }),
  ],
  test: { environment: 'node' },
});
