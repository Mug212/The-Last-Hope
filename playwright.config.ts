import { defineConfig } from '@playwright/test';
const gpu = { channel: 'chromium', launchOptions: { args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--force_high_performance_gpu', '--autoplay-policy=no-user-gesture-required'] } };
export default defineConfig({
  testDir: 'e2e', timeout: 60000, workers: 3, fullyParallel: true, reporter: 'line',
  use: { baseURL: 'http://localhost:5184', viewport: { width: 1100, height: 640 }, ...(process.platform === 'win32' ? gpu : { channel: 'chromium' }) },
  webServer: [
    { command: 'npx vite --port 5184 --strictPort --bypass-lock', url: 'http://localhost:5184', reuseExistingServer: false },
    { command: 'npx vite build && npx vite preview --port 5185 --strictPort', url: 'http://localhost:5185', reuseExistingServer: false, timeout: 60000 },
  ],
});
