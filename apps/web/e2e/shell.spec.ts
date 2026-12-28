import { expect, test } from '@playwright/test';

const SOURCE_URL = 'https://github.com/frudotz/masa';

test.describe('Shell, zero external requests, lazy game slot, legal, and storage', () => {
  test('renders shell, exposes keyboard skip link, and loads game slot lazily with zero external requests', async ({
    page,
    browserName,
  }) => {
    const requestedUrls: string[] = [];
    const externalUrls: string[] = [];

    page.on('request', (req) => {
      const url = req.url();
      requestedUrls.push(url);
      const parsed = new URL(url);
      if (parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
        externalUrls.push(url);
      }
    });

    await page.goto('./', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('screen-catalogue')).toBeVisible();
    await expect(page.getByTestId('demo-adapter-banner')).toBeVisible();

    // Unsupported modes are omitted (fleet & color-cards have no hotseat button).
    await expect(page.getByTestId('play-hotseat-fleet')).toHaveCount(0);
    await expect(page.getByTestId('play-hotseat-color-cards')).toHaveCount(0);
    await expect(page.getByTestId('play-hotseat-checkers')).toBeVisible();

    // Skip link works via keyboard.
    const tabKey =
      browserName === 'webkit' && process.platform === 'darwin'
        ? 'Alt+Tab'
        : 'Tab';
    await page.keyboard.press(tabKey);
    await expect(page.getByTestId('skip-link')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#main')).toBeFocused();

    // Initial route must NOT fetch the lazy DemoTableSlot chunk.
    const initialLazyChunks = requestedUrls.filter((u) =>
      u.includes('DemoTableSlot'),
    );
    expect(initialLazyChunks).toEqual([]);

    // Navigate across every primary screen and verify zero external requests.
    await page.getByTestId('nav-lobby').click();
    await expect(page.getByTestId('screen-lobby')).toBeVisible();

    await page.getByTestId('nav-settings').click();
    await expect(page.getByTestId('screen-settings')).toBeVisible();

    await page.getByTestId('footer-about-link').click();
    await expect(page.getByTestId('screen-about')).toBeVisible();

    // Open local game -> dynamic import fetches DemoTableSlot chunk.
    await page.getByTestId('nav-catalogue').click();
    await page.getByTestId('play-bots-checkers').click();
    await expect(page.getByTestId('lazy-game-slot')).toBeVisible();
    expect(
      requestedUrls.some(
        (u) => u.includes('DemoTableSlot') && u.endsWith('.js'),
      ),
    ).toBe(true);

    // Zero requests left the origin across the whole session.
    expect(externalUrls).toEqual([]);
  });

  test('About / Legal screen is reachable from footer and settings in TR and EN with required notices', async ({
    page,
  }) => {
    await page.goto('./', { waitUntil: 'networkidle' });

    // Reachable from footer
    await page.getByTestId('footer-about-link').click();
    await expect(page.getByTestId('screen-about')).toBeVisible();
    await expect(page.getByTestId('about-copyright')).toHaveText(
      'Masa, Copyright (C) 2026 frudotz',
    );
    await expect(page.getByTestId('about-attribution')).toHaveText(
      'Based on Masa by frudotz',
    );
    await expect(page.getByTestId('about-licence-card')).toContainText(
      'GNU AGPL-3.0',
    );
    await expect(page.getByTestId('about-licence-card')).toContainText(
      'HİÇBİR GARANTİ',
    );
    const link = page.getByTestId('about-source-link');
    await expect(link).toHaveAttribute('href', SOURCE_URL);

    // Reachable from settings in English too
    await page.getByTestId('nav-settings').click();
    await page.getByTestId('settings-locale-select').selectOption('en');
    await page.getByTestId('settings-about-link').click();
    await expect(page.getByTestId('screen-about')).toBeVisible();
    await expect(page.getByTestId('about-copyright')).toHaveText(
      'Masa, Copyright (C) 2026 frudotz',
    );
    await expect(page.getByTestId('about-attribution')).toHaveText(
      'Based on Masa by frudotz',
    );
    await expect(page.getByTestId('about-licence-card')).toContainText(
      'WITHOUT ANY WARRANTY',
    );
    await expect(page.getByTestId('about-source-link')).toHaveAttribute(
      'href',
      SOURCE_URL,
    );
  });

  test('persists preferences in IndexedDB and falls back cleanly when IndexedDB is unavailable', async ({
    page,
  }) => {
    await page.goto('./settings', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('settings-storage-status')).toContainText(
      'IndexedDB',
    );
    await page.getByTestId('settings-locale-select').selectOption('en');
    await page.getByTestId('settings-theme-select').selectOption('light');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('html')).toHaveAttribute(
      'data-preferences-saved',
      'true',
    );

    // Reload and confirm IndexedDB restored preferences.
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  });

  test('continues working with memory fallback when IndexedDB throws', async ({
    context,
  }) => {
    const page = await context.newPage();
    await page.addInitScript(() => {
      Object.defineProperty(window, 'indexedDB', {
        configurable: true,
        get() {
          throw new DOMException('Blocked by test', 'SecurityError');
        },
      });
    });

    await page.goto('./settings', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('settings-storage-status')).toContainText(
      'bellekte',
    );
    await page.getByTestId('settings-theme-select').selectOption('light');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  });
});
