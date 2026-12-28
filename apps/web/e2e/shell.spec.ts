import { expect, test } from '@playwright/test';

test('renders the static shell and exposes a keyboard skip link', async ({
  page,
  browserName,
}) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Masa' })).toBeVisible();
  const tabKey =
    browserName === 'webkit' && process.platform === 'darwin'
      ? 'Alt+Tab'
      : 'Tab';
  await page.keyboard.press(tabKey);
  await expect(page.getByRole('link', { name: 'İçeriğe geç' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('main')).toBeFocused();
});
