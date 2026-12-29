import { expect, test, type Page } from '@playwright/test';
import { SCREENS } from './screens';

const SOURCE_URL = 'https://github.com/frudotz/masa';
/** What docs/SECURITY_PRIVACY.md plans for the static site: nothing but our own files. */
const POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "manifest-src 'self'",
  "worker-src 'self'",
].join('; ');

async function expectAbout(page: Page, warranty: string): Promise<void> {
  await expect(page.getByTestId('screen-about')).toBeVisible();
  await expect(page.getByTestId('about-copyright')).toHaveText(
    'Masa, Copyright (C) 2026 frudotz',
  );
  await expect(page.getByTestId('about-attribution')).toHaveText(
    'Based on Masa by frudotz',
  );
  await expect(page.getByTestId('about-licence')).toContainText('GNU AGPL-3.0');
  await expect(page.getByTestId('about-warranty')).toContainText(warranty);
  await expect(page.getByTestId('about-source')).toHaveAttribute(
    'href',
    SOURCE_URL,
  );
}

test.describe('Shell', () => {
  test('loads a game only when it is played and asks no other server', async ({
    page,
    browserName,
  }) => {
    const urls: URL[] = [];
    page.on('request', (request) => urls.push(new URL(request.url())));
    // Without the few lines that register the service worker, which stand apart from the app.
    const scripts = () =>
      urls.filter(({ pathname }) => /\/assets\/.*\.js$/.test(pathname)).length;

    await page.goto('./', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('screen-home')).toBeVisible();
    await expect(page.getByTestId('home-attribution')).toContainText('frudotz');
    await expect(page.getByTestId('home-source')).toHaveAttribute(
      'href',
      SOURCE_URL,
    );
    expect(scripts(), 'home needs one script').toBe(1);

    await page.keyboard.press(
      browserName === 'webkit' && process.platform === 'darwin'
        ? 'Alt+Tab'
        : 'Tab',
    );
    await expect(page.getByTestId('skip-link')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#main')).toBeFocused();

    await page.getByTestId('home-settings').click();
    await expect(page.getByTestId('screen-settings')).toBeVisible();
    await page.goBack();
    await page.getByTestId('home-about').click();
    await expect(page.getByTestId('screen-about')).toBeVisible();
    await page.goBack();
    expect(scripts()).toBe(1);

    await page.getByTestId('home-game-race-board').click();
    await page.getByTestId('room-start').click();
    await expect(page.getByTestId('race-board')).toBeVisible();
    expect(scripts()).toBeGreaterThan(1);
    expect(
      urls.filter(
        ({ hostname }) => !['localhost', '127.0.0.1'].includes(hostname),
      ),
    ).toEqual([]);
  });

  test('works under a policy that allows only our own files', async ({
    page,
  }) => {
    const refused: string[] = [];
    page.on('console', (message) => {
      if (/content.security.policy/i.test(message.text()))
        refused.push(message.text());
    });
    await page.route('**/*', async (route) => {
      if (route.request().resourceType() !== 'document')
        return route.fallback();
      const response = await route.fetch();
      await route.fulfill({
        response,
        headers: {
          ...response.headers(),
          'content-security-policy': POLICY,
        },
      });
    });
    for (const { path, ready } of SCREENS) {
      await page.goto(path);
      await expect(page.getByTestId(ready)).toBeVisible();
    }
    expect(refused).toEqual([]);

    // The policy was really on: an inline script does not run.
    const ran = await page.evaluate(() => {
      const script = document.createElement('script');
      script.textContent = 'document.title = "inline"';
      document.head.append(script);
      return document.title === 'inline';
    });
    expect(ran).toBe(false);
  });

  test('licence, author and source are named in both languages', async ({
    page,
  }) => {
    await page.goto('./', { waitUntil: 'networkidle' });
    await page.getByTestId('home-about').click();
    await expectAbout(page, 'HİÇBİR GARANTİ');

    await page.goto('./settings', { waitUntil: 'networkidle' });
    await page.getByTestId('settings-locale').selectOption('en');
    await page.getByTestId('settings-about').click();
    await expectAbout(page, 'WITHOUT ANY WARRANTY');
  });

  test('keeps the settings in the browser', async ({ page }) => {
    await page.goto('./settings', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('settings-storage')).toContainText(
      'IndexedDB',
    );
    await page.getByTestId('settings-locale').selectOption('en');
    await page.getByTestId('settings-sound').check();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('html')).toHaveAttribute(
      'data-preferences-saved',
      'true',
    );
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByTestId('settings-sound')).toBeChecked();
  });

  test('a mistyped game opens no other game', async ({ page }) => {
    for (const path of ['play/checker', 'table/checker', 'rules/checker']) {
      await page.goto(`./${path}`);
      await expect(page.getByTestId('screen-error')).toHaveAttribute(
        'data-error-kind',
        'not-found',
      );
    }
  });

  test('goes on without storage', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'indexedDB', {
        configurable: true,
        get() {
          throw new DOMException('Blocked by test', 'SecurityError');
        },
      });
    });
    await page.goto('./settings', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('settings-storage')).not.toContainText(
      'IndexedDB',
    );
    await page.getByTestId('settings-locale').selectOption('en');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  });
});
