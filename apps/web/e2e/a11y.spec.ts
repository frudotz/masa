import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { SCREENS } from './screens';

async function expectNoViolations(page: Page): Promise<void> {
  // No page has frames. The default mode also opens an empty tab, which can hang in Firefox.
  const { violations } = await new AxeBuilder({ page })
    .setLegacyMode()
    .analyze();
  expect(violations, JSON.stringify(violations, null, 1)).toEqual([]);
}

test.describe('Accessibility', () => {
  for (const { name, path, ready } of SCREENS)
    test(`axe finds nothing on ${name}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      for (const viewport of [
        { width: 1280, height: 800 },
        { width: 390, height: 844 },
      ]) {
        await page.setViewportSize(viewport);
        await page.goto(path);
        await expect(page.getByTestId(ready)).toBeVisible();
        await expectNoViolations(page);
      }
    });

  test('axe finds nothing in the dialogs and on the end screen', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('./play/checkers');
    await page.getByTestId('room-change-game').click();
    await expect(page.getByTestId('choose-checkers')).toBeVisible();
    await expectNoViolations(page);

    await page.goto('./table/checkers');
    await page.getByTestId('table-menu').click();
    await expect(page.getByTestId('table-menu-dialog')).toBeVisible();
    await expectNoViolations(page);
    await page.getByTestId('menu-resign').click();
    await expect(page.getByTestId('table-confirm-dialog')).toBeVisible();
    await expectNoViolations(page);
    await page.getByTestId('confirm-yes').click();
    await expect(page.getByTestId('result-reason')).toBeVisible();
    await expectNoViolations(page);
  });

  test('respects the reduced motion of the system and of the settings', async ({
    page,
  }) => {
    const duration = () =>
      page.evaluate(() =>
        getComputedStyle(document.documentElement)
          .getPropertyValue('--motion-duration')
          .trim(),
      );
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('./settings');
    expect(['0ms', '0s']).toContain(await duration());
    const toggle = page.getByTestId('settings-motion');
    await expect(toggle).toBeChecked();

    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await toggle.uncheck();
    await expect(page.locator('html')).toHaveAttribute(
      'data-reduced-motion',
      'false',
    );
    await toggle.check();
    await expect(page.locator('html')).toHaveAttribute(
      'data-reduced-motion',
      'true',
    );
    expect(['0ms', '0s']).toContain(await duration());
  });
});
