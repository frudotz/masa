import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const SCREENS = [
  { name: 'catalogue', path: './', readyTestId: 'screen-catalogue' },
  { name: 'lobby', path: './room/M4SA7K2P', readyTestId: 'lobby-seats-card' },
  {
    name: 'table',
    path: './table/checkers',
    readyTestId: 'lazy-game-slot',
  },
  { name: 'result', path: './result', readyTestId: 'screen-result' },
  { name: 'settings', path: './settings', readyTestId: 'screen-settings' },
  { name: 'about', path: './about', readyTestId: 'screen-about' },
  {
    name: 'error-quota',
    path: './error/quota-exhausted',
    readyTestId: 'screen-error',
  },
] as const;

test.describe('Accessibility (axe-core 0 violations in both themes + reduced motion)', () => {
  for (const theme of ['dark', 'light'] as const) {
    test(`axe reports 0 violations on every screen in ${theme} theme`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('./settings', { waitUntil: 'networkidle' });
      await page.getByTestId('settings-theme-select').selectOption(theme);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await expect(page.locator('html')).toHaveAttribute(
        'data-preferences-saved',
        'true',
      );

      for (const screen of SCREENS) {
        await page.goto(screen.path, { waitUntil: 'networkidle' });
        await expect(page.getByTestId(screen.readyTestId)).toBeVisible();
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);

        const result = await new AxeBuilder({ page }).analyze();
        expect(
          result.violations,
          `axe violations on ${screen.name} (${theme}): ${JSON.stringify(result.violations)}`,
        ).toEqual([]);
      }
    });
  }

  test('respects OS prefers-reduced-motion and settings reduced-motion toggle', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('./settings', { waitUntil: 'networkidle' });

    const motionDuration = await page.evaluate(() =>
      getComputedStyle(document.documentElement)
        .getPropertyValue('--motion-duration')
        .trim(),
    );
    expect(['0ms', '0s']).toContain(motionDuration);
    await expect(
      page.getByTestId('settings-reduced-motion-toggle'),
    ).toBeChecked();

    // Emulate no-preference, then toggle explicitly via Settings.
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.getByTestId('settings-reduced-motion-toggle').uncheck();
    await expect(page.locator('html')).toHaveAttribute(
      'data-reduced-motion',
      'false',
    );
    await page.getByTestId('settings-reduced-motion-toggle').check();
    await expect(page.locator('html')).toHaveAttribute(
      'data-reduced-motion',
      'true',
    );
    const forcedDuration = await page.evaluate(() =>
      getComputedStyle(document.documentElement)
        .getPropertyValue('--motion-duration')
        .trim(),
    );
    expect(['0ms', '0s']).toContain(forcedDuration);
  });
});
