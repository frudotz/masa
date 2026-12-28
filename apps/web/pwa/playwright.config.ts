import { defineConfig } from '@playwright/test';

const baseURL = new URL(process.env.VITE_BASE ?? '/', 'http://localhost:4273')
  .href;
export default defineConfig({
  testDir: '.',
  testMatch: 'pwa.spec.ts',
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
  use: { baseURL },
  webServer: {
    command: 'corepack pnpm --filter @masa/web preview --port 4273',
    url: baseURL,
    reuseExistingServer: false,
  },
});
