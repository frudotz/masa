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

/** What the choice "relay only" does to a table that is already open. */
test.skip(({ browserName }) => browserName !== 'chromium', 'Chromium only');
test.use({
  launchOptions: [
    ({ browserName }, use) => use(launchOptions(browserName)),
    { scope: 'worker' },
  ],
});
test.setTimeout(120_000);

let product: Product;
test.beforeAll(async () => {
  product = await startProduct();
});
test.afterAll(() => product?.stop());

type Watched = { links: RTCPeerConnection[] };
/** Remembers every direct link of the page, and lets none of them ask a server outside. */
const watch = (page: Page) =>
  page.addInitScript(() => {
    const links: RTCPeerConnection[] = [];
    Object.assign(globalThis, { links });
    globalThis.RTCPeerConnection = class extends RTCPeerConnection {
      constructor() {
        super({ iceServers: [] });
        links.push(this);
      }
    };
  });
const states = (page: Page) =>
  page.evaluate(() =>
    (globalThis as unknown as Watched).links.map(
      ({ connectionState }) => connectionState,
    ),
  );

for (const chooser of ['host', 'guest'] as const)
  test(`the ${chooser} of an open match hides the address, and the match goes on`, async ({
    browser,
  }) => {
    const host = await player(browser);
    const guest = await player(browser);
    for (const { page } of [host, guest]) await watch(page);
    await guest.page.goto(await openRoom(host.page, product.site));
    await enter(guest.page, 'Derya');
    await expect(host.page.getByTestId('room-seats')).toContainText('Derya');
    await begin(host.page, guest.page, 'checkers-board');
    const tables = [host.page, guest.page];
    await moveOnce(tables);
    for (const page of tables)
      await expect.poll(() => states(page)).toContain('connected');

    const { page } = chooser === 'host' ? host : guest;
    const before = (await states(page)).length;
    // Inside the page, because a reload would read the choice anew anyway.
    const table = new URL(page.url());
    const go = (path: string) =>
      page.evaluate((to) => {
        history.pushState(null, '', to);
        dispatchEvent(new PopStateEvent('popstate'));
      }, path);
    await go('/settings');
    await page.getByTestId('settings-relay-only').check();
    await expect
      .poll(async () => new Set(await states(page)))
      .toEqual(new Set(['closed']));
    await go(table.pathname + table.search);
    await expect(page.getByTestId('checkers-board')).toBeVisible();
    for (let turn = 1; turn < 4; turn++) await moveOnce(tables, turn);
    expect(await states(page)).toHaveLength(before);
    expect([...host.problems, ...guest.problems]).toEqual([]);
    await guest.close();
    await host.close();
  });
