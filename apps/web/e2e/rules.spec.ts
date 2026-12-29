import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const GAMES = [
  'race-board',
  'backgammon',
  'fleet',
  'chess',
  'color-cards',
  'checkers',
  'okey',
  'okey-101',
  'batak',
  'pisti',
];
/** The texts come with docs/short-rules; without the folder the pages say so. */
const texts = existsSync(resolve('docs/rules/short'));
const body = texts ? 'rules-text' : 'rules-missing';

test.describe('Rules', () => {
  test('lead from home to every game and on to the others', async ({
    page,
  }) => {
    await page.goto('./');
    await page.getByTestId('home-rules').click();
    await expect(page).toHaveURL(/\/rules$/);
    for (const game of GAMES) {
      await page.getByTestId(`rules-${game}`).click();
      await expect(page).toHaveURL(new RegExp(`/rules/${game}$`));
      await expect(page.getByTestId(body)).toBeVisible();
      await expect(page.getByTestId(`rules-${game}`)).toHaveCount(0);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
    }
  });

  test('open over the room and over the table without leaving them', async ({
    page,
  }) => {
    await page.goto('./');
    await page.getByTestId('home-game-checkers').click();
    // By keyboard: Safari does not focus a button that is clicked.
    await page.getByTestId('rules-open').press('Enter');
    const dialog = page.getByTestId('rules-dialog');
    await expect(dialog.getByTestId(body)).toBeVisible();
    const { violations } = await new AxeBuilder({ page })
      .setLegacyMode()
      .analyze();
    expect(violations, JSON.stringify(violations, null, 1)).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId('rules-open')).toBeFocused();

    await page.getByTestId('room-start').click();
    await page.getByTestId('table-menu').click();
    await page.getByTestId('menu-rules').click();
    await expect(dialog.getByTestId(body)).toBeVisible();
    await page.getByTestId('rules-close').click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId('checkers-board')).toBeVisible();
  });

  test('speak the chosen language', async ({ page }) => {
    test.skip(!texts, 'docs/rules/short is not in this checkout');
    await page.goto('./');
    await page.getByTestId('home-language').click();
    await page.getByTestId('home-rules').click();
    await page.getByTestId('rules-chess').click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Chess',
    );
    await expect(page.getByTestId('rules-text')).toContainText('king');
  });
});
