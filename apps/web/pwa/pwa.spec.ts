import { expect, test } from '@playwright/test';

test('deep links, reload, and invite fragment', async ({ page }) => {
  await page.goto('./settings');
  await expect(page.getByTestId('screen-settings')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('screen-settings')).toBeVisible();
  await page.goto('./j#M4SA7K2P.secret12345678');
  await expect(page).toHaveURL(/room\/M4SA7K2P$/);
});

test('cached game opens offline after a visit', async ({ page, context }) => {
  await page.goto('./');
  await page.getByTestId('home-game-race-board').click();
  await page.getByTestId('room-start').click();
  await expect(page.getByTestId('race-board')).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBe(true);
  await page.reload();
  await expect(page.getByTestId('race-board')).toBeVisible();
  await context.setOffline(true);
  await page.goto('./');
  await expect(page.getByTestId('screen-home')).toBeVisible();
  await page.getByTestId('home-game-race-board').click();
  await page.getByTestId('room-start').click();
  await expect(page.getByTestId('race-board')).toBeVisible();
});
