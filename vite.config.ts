import { defineConfig } from 'vite';
export default defineConfig({
  base: './',
  server: { port: 5173, hmr: false }, // a reload loads the whole valley again, so it happens on F5 and not on every save
  build: { target: 'es2022', chunkSizeWarningLimit: 4000, assetsInlineLimit: 0 },
});
