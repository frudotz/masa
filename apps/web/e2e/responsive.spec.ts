import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';

const VIEWPORTS = [
  { width: 320, height: 640 },
  { width: 360, height: 740 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
  { width: 1920, height: 1080 },
] as const;

const SCREENS = [
  { name: 'catalogue', path: './', readyTestId: 'screen-catalogue' },
  { name: 'lobby', path: './room/M4SA7K2P', readyTestId: 'lobby-seats-card' },
  { name: 'table', path: './table/checkers', readyTestId: 'lazy-game-slot' },
  { name: 'result', path: './result', readyTestId: 'screen-result' },
  { name: 'settings', path: './settings', readyTestId: 'screen-settings' },
  { name: 'about', path: './about', readyTestId: 'screen-about' },
  {
    name: 'error',
    path: './error/quota-exhausted',
    readyTestId: 'screen-error',
  },
] as const;

const SCREENSHOT_DIR = resolve(import.meta.dirname, 'screenshots');
const SHOULD_CAPTURE = process.env['CAPTURE_SCREENSHOTS'] === '1';

test.describe('Responsive zero horizontal overflow across 320..1920 px', () => {
  for (const vp of VIEWPORTS) {
    test(`no horizontal overflow at ${vp.width}px on every screen`, async ({
      page,
      browserName,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      if (
        SHOULD_CAPTURE &&
        browserName === 'chromium' &&
        (vp.width === 360 || vp.width === 1280)
      ) {
        await mkdir(SCREENSHOT_DIR, { recursive: true });
        await page.emulateMedia({ colorScheme: 'dark' });
      }

      for (const screen of SCREENS) {
        await page.goto(screen.path, { waitUntil: 'networkidle' });
        await expect(page.getByTestId(screen.readyTestId)).toBeVisible();

        const metrics = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        }));
        expect(
          metrics.scrollWidth,
          `Horizontal overflow on ${browserName} ${vp.width}px ${screen.name}: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`,
        ).toBeLessThanOrEqual(metrics.innerWidth);

        if (
          SHOULD_CAPTURE &&
          browserName === 'chromium' &&
          (vp.width === 360 || vp.width === 1280)
        ) {
          await page.screenshot({
            path: resolve(SCREENSHOT_DIR, `${screen.name}-${vp.width}.jpg`),
            type: 'jpeg',
            quality: 78,
            fullPage: false,
          });
          if (screen.name === 'catalogue' && vp.width === 1280) {
            await page.getByTestId('quick-theme-btn').click();
            await expect(page.locator('html')).toHaveAttribute(
              'data-theme',
              'light',
            );
            await page.screenshot({
              path: resolve(SCREENSHOT_DIR, 'catalogue-light-1280.jpg'),
              type: 'jpeg',
              quality: 78,
              fullPage: false,
            });
            await page.getByTestId('quick-theme-btn').click();
            await expect(page.locator('html')).toHaveAttribute(
              'data-theme',
              'dark',
            );
          }
        }
      }
    });
  }
});
