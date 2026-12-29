import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';
import { launchOptions } from '../../packages/network/browser/table';

test.use({
  launchOptions: [
    ({ browserName }, use) => use(launchOptions(browserName)),
    { scope: 'worker' },
  ],
});

/**
 * A policy in the page cannot forbid frames, and not every host sends headers. So the page itself
 * does not run inside a page of another origin, where unseen buttons could take a player's clicks.
 */
const outer = (site: string) =>
  `<!doctype html><title>outer</title><iframe src="${site}" width="900" height="700"></iframe>`;

test('inside a foreign page there is only the way out', async ({
  page,
  baseURL,
}) => {
  // A real server: Chromium lets no mocked page reach this computer.
  const foreign = createServer((_, response) =>
    response.setHeader('Content-Type', 'text/html').end(outer(baseURL!)),
  );
  await new Promise<void>((resolve) =>
    foreign.listen(0, '127.0.0.1', () => resolve()),
  );
  const { port } = foreign.address() as AddressInfo;
  await page.goto(`http://127.0.0.1:${port}/`);
  const frame = page.frameLocator('iframe');
  const way = frame.getByTestId('framed-open');
  await expect(way).toBeVisible();
  await expect(frame.locator('button, input')).toHaveCount(0);
  await expect(frame.locator('a')).toHaveCount(1);
  const [own] = await Promise.all([page.waitForEvent('popup'), way.click()]);
  await expect(own.getByTestId('home-game-checkers')).toBeVisible();
  expect(await own.evaluate(() => globalThis.opener)).toBeNull();
  foreign.closeAllConnections();
  foreign.close();
});

test('inside a page of its own origin everything works', async ({
  page,
  baseURL,
}) => {
  await page.route('**/outer', (route) =>
    route.fulfill({ contentType: 'text/html', body: outer(baseURL!) }),
  );
  await page.goto(new URL('/outer', baseURL).href);
  await expect(
    page.frameLocator('iframe').getByTestId('home-game-checkers'),
  ).toBeVisible();
});
