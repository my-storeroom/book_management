import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// GitHub Pages ではリポジトリ名がパスに入るため、デプロイ時に BASE_PATH を渡す。
export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  plugins: [react()],
  test: { environment: 'node' },
});
