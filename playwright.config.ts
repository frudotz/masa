import { defineConfig } from '@playwright/test';

const baseURL = new URL(process.env.VITE_BASE ?? '/', 'http://localhost:4173')
  .href;

export default defineConfig({
  testDir: './apps/web/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
  use: { baseURL },
  webServer: {
    command: 'corepack pnpm --filter @masa/web preview',
    url: baseURL,
    reuseExistingServer: false,
  },
});
