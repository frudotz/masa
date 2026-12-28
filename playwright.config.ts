import { defineConfig } from '@playwright/test';

// Another checkout may hold the usual port.
const port = Number(process.env.PLAYWRIGHT_PORT ?? 4173);
const baseURL = new URL(
  process.env.VITE_BASE ?? '/',
  `http://localhost:${port}`,
).href;

export default defineConfig({
  testDir: '.',
  testMatch: [
    'apps/web/e2e/**/*.spec.ts',
    'packages/test-fixtures/browser/**/*.spec.ts',
    'packages/network/browser/**/*.spec.ts',
    'tests/security/**/*.spec.ts',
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
    command: `corepack pnpm --filter @masa/web preview --port ${port}`,
    url: baseURL,
    reuseExistingServer: false,
  },
});
