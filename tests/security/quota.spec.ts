import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test, type Page } from '@playwright/test';
import {
  begin,
  enter,
  moveOnce,
  openRoom,
  player,
  startProduct,
  type Product,
} from '../../apps/web/e2e/online';
import { launchOptions } from '../../packages/network/browser/table';
import { capacity, dayOf, newLedger } from '../../workers/signaling/src/ledger';

/**
 * Quota drill (ADR-0007, R-04 D-07) as a player sees it: which words come, and that everything
 * without the service goes on. How often clients ask is measured in quota.test.ts.
 */
test.skip(({ browserName }) => browserName !== 'chromium', 'Chromium only');
test.use({
  launchOptions: [
    ({ browserName }, use) => use(launchOptions(browserName)),
    { scope: 'worker' },
  ],
});
// The last test stops the service for good.
test.describe.configure({ mode: 'default' });
test.setTimeout(120_000);

let product: Product;
test.beforeAll(async () => {
  product = await startProduct();
});
test.afterAll(() => product?.stop());

const fill = (pool: 'rooms' | 'relay') => {
  const { lab } = product;
  const day = dayOf(lab.now());
  return lab.writeLedger(
    JSON.stringify({ ...newLedger(day), [pool]: capacity(pool, 0.5) }),
  );
};
const QUOTA = /online kota doldu\. Saat \d\d[:.]\d\d olunca açılır\. Botlar/;

/** Presses invite and returns what the page says. */
async function askForRoom(page: Page): Promise<string> {
  await page.goto(`${product.site}/play/checkers`);
  await expect(page.locator('html')).toHaveAttribute(
    'data-preferences-saved',
    'true',
  );
  if (await page.getByTestId('invite-name').count())
    await page.getByTestId('invite-name').fill('Ada');
  await page.getByTestId('room-invite').click();
  return page.getByTestId('room-error').innerText();
}
/** Static pages, a bot game and a game for two on this device. */
async function playAlone(page: Page): Promise<void> {
  await page.goto(product.site);
  await expect(page.getByTestId('home-game-checkers')).toBeVisible();
  await page.goto(`${product.site}/play/checkers`);
  await page.getByTestId('room-start').click();
  await expect(page.getByTestId('checkers-board')).toBeVisible();
  await moveOnce([page]);
  // The bot answers, and it is my turn again.
  await moveOnce([page], 1);
}

test('relay only without a relay: the reason is said, and nobody tries a direct way', async ({
  browser,
}) => {
  await product.lab.create(); // The ledger exists from the first room on.
  await fill('relay');
  const host = await player(browser);
  const guest = await player(browser);
  const signals: string[] = [];
  for (const { page } of [host, guest]) {
    await page.addInitScript(() => {
      Object.assign(globalThis, { peers: 0 });
      globalThis.RTCPeerConnection = class extends RTCPeerConnection {
        constructor(configuration?: RTCConfiguration) {
          super(configuration);
          (globalThis as unknown as { peers: number }).peers++;
        }
      };
    });
    page.on('websocket', (socket) =>
      socket.on('framesent', ({ payload }) => signals.push(String(payload))),
    );
    await page.goto(`${product.site}/play/checkers`);
    await page.getByTestId('relay-only').check();
    await expect(page.locator('html')).toHaveAttribute(
      'data-preferences-saved',
      'true',
    );
  }
  await guest.page.goto(await openRoom(host.page, product.site));
  await enter(guest.page, 'Derya');
  for (const { page } of [host, guest]) {
    await expect(page.getByTestId('connection-state')).toHaveAttribute(
      'data-status',
      'quota-exhausted',
    );
    await expect(page.getByTestId('connection-note')).toContainText(
      /kota.*\d\d[:.]\d\d/s,
    );
    expect(
      await page.evaluate(
        () => (globalThis as unknown as { peers: number }).peers,
      ),
    ).toBe(0);
  }
  await expect(host.page.getByTestId('room-start')).toBeDisabled();
  expect(signals.length).toBeGreaterThan(0);
  expect(signals.join('\n')).not.toMatch(/"candidates"|"description"|v=0/);
  await guest.close();
  await host.close();
  const { lab } = product;
  await lab.writeLedger(JSON.stringify(newLedger(dayOf(lab.now()))));
});

test('each end of the service has its own words, and matches and bots go on', async ({
  browser,
}) => {
  const { site, service, lab } = product;
  const [host, guest, alone] = await Promise.all([
    player(browser),
    player(browser),
    player(browser),
  ]);
  await guest.page.goto(await openRoom(host.page, site));
  await enter(guest.page, 'Derya');
  await expect(host.page.getByTestId('room-seats')).toContainText('Derya');
  await begin(host.page, guest.page, 'checkers-board');
  const tables = [host.page, guest.page];
  let turn = 0;
  await moveOnce(tables, turn++);

  let asked = 0;
  alone.page.on('request', (request) => {
    if (request.url().startsWith(service) && request.method() === 'POST')
      asked++;
  });
  const state = async (words: RegExp, requests = 1) => {
    asked = 0;
    expect(await askForRoom(alone.page)).toMatch(words);
    await playAlone(alone.page);
    expect(asked, 'one press is one request').toBe(requests);
    await moveOnce(tables, turn++);
  };

  await test.step('error 1027 that the page can read', async () => {
    await alone.page.route(`${service}/**`, (route) =>
      route.fulfill({
        status: 429,
        headers: { 'Access-Control-Allow-Origin': site },
        body: 'error code: 1027',
      }),
    );
    await state(QUOTA);
    await alone.page.unroute(`${service}/**`);
  });
  await test.step('error 1027 without CORS headers', async () => {
    // A real server, because Playwright adds these headers to every answer that it makes up.
    const platform = createServer((_request, response) => {
      response.statusCode = 429;
      response.end('error code: 1027');
    });
    await new Promise<void>((resolve) =>
      platform.listen(0, '127.0.0.1', () => resolve()),
    );
    const { port } = platform.address() as AddressInfo;
    await alone.page.route(`${service}/**`, (route) =>
      route.continue({
        url: `http://127.0.0.1:${port}${new URL(route.request().url()).pathname}`,
      }),
    );
    // The browser hides the answer, so the page cannot know that it is the quota.
    await state(/Oda servisine ulaşılamadı.*botlarla yine oynayabilirsin/);
    await alone.page.unroute(`${service}/**`);
    platform.close();
  });
  await test.step('Durable Objects fail', async () => {
    await lab.set({ roomsDown: true });
    await state(/Oda servisi şu an cevap veremiyor/);
    await lab.set({ roomsDown: false });
  });
  await test.step('the room budget is closed', async () => {
    await fill('rooms');
    await state(QUOTA);
  });
  await test.step('the service is gone', async () => {
    await lab.stop();
    await state(/Oda servisine ulaşılamadı/);
    for (const page of tables)
      await expect(page.getByTestId('checkers-board')).toBeVisible();
    for (let i = 0; i < 3; i++) await moveOnce(tables, turn++);
  });
  for (const { problems, close } of [host, guest, alone]) {
    expect(problems).toEqual([]);
    await close();
  }
});
