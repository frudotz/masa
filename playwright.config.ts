import { defineConfig } from '@playwright/test';

const baseURL = new URL(process.env.VITE_BASE ?? '/', 'http://localhost:4173')
  .href;

export default defineConfig({
  testDir: '.',
  testMatch: [
    'apps/web/e2e/**/*.spec.ts',
    'packages/test-fixtures/browser/**/*.spec.ts',
    'packages/network/browser/**/*.spec.ts',
  ],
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
