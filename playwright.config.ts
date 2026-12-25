import { defineConfig } from '@playwright/test';
const gpu = { channel: 'chromium', launchOptions: { args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] } };
export default defineConfig({
  testDir: 'e2e', timeout: 60000, workers: 3, fullyParallel: true, reporter: 'line',
  use: { baseURL: 'http://localhost:5174', viewport: { width: 1100, height: 640 }, ...(process.platform === 'win32' ? gpu : { channel: 'chromium' }) },
  webServer: [
    { command: 'npx vite --port 5174 --strictPort', url: 'http://localhost:5174', reuseExistingServer: false },
    { command: 'npx vite build && npx vite preview --port 5175 --strictPort', url: 'http://localhost:5175', reuseExistingServer: false, timeout: 60000 },
  ],
});
