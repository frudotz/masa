import { expect, test } from '@playwright/test';
import { launchOptions } from '../../../packages/network/browser/table';
import { CONNECT, enter, openRoom, player, startProduct } from './online';
import type { Product } from './online';
import { CARD_OFFERS } from './matches';

test.use({
  launchOptions: [
    ({ browserName }, use) => use(launchOptions(browserName)),
    { scope: 'worker' },
  ],
});
test.setTimeout(240_000);

let product: Product;
test.beforeAll(async () => {
  // The real limit of 30 a minute: all six sit behind one address, as in one home.
  product = await startProduct(30);
});
test.afterAll(() => product?.stop());

test('six people join one after the other and play cards through reloads', async ({
  browser,
  browserName,
}) => {
  const names = ['Derya', 'Can', 'Nazlı', 'Ege', 'Su'];
  const host = await player(browser);
  const guests = await Promise.all(names.map(() => player(browser, 390)));
  const link = await openRoom(host.page, product.site, 'color-cards');
  await Promise.all(
    guests.map(async ({ page }, i) => {
      await page.goto(link);
      await enter(page, names[i]!);
      await page.getByTestId('room-ready').click(CONNECT);
    }),
  );
  const seats = host.page.getByTestId('room-seats');
  for (const name of names) await expect(seats).toContainText(name);
  // Playwright's WebKit finds a direct path on some computers and takes the relay on others.
  await expect(host.page.getByTestId('connection-state')).toHaveAttribute(
    'data-status',
    browserName === 'webkit' ? /^(relay|direct)$/ : 'direct',
    CONNECT,
  );
  await host.page.getByTestId('room-start').click(CONNECT);
  const pages = [host, ...guests].map(({ page }) => page);
  const seated = () =>
    Promise.all(
      pages.map(async (page) => {
        await expect(page.getByTestId('cards-hand')).toBeVisible(CONNECT);
        await expect(page.locator('[data-testid^="rival-"]')).toHaveCount(5);
      }),
    );
  await seated();

  /** Presses whatever is offered until `turns` of the pages were on turn. */
  const play = async (turns: number) => {
    let last = Date.now();
    for (let made = 0; made < turns;) {
      // Pressed this fast, the relay's allowance of the host for one minute can run out. Then the
      // next message waits for the next minute.
      if (Date.now() - last > 70_000) throw new Error(`Only ${made} presses`);
      for (const page of pages) {
        const offers = page.locator(CARD_OFFERS);
        if (!(await offers.count())) continue;
        // Only the corner of a card in the hand is free.
        await offers
          .first()
          .click({ position: { x: 30, y: 40 }, timeout: 2_000 })
          .then(
            () => {
              made++;
              last = Date.now();
            },
            () => undefined,
          );
      }
      await pages[0]!.waitForTimeout(50);
    }
  };
  await play(8);
  await Promise.all([pages[0]!, pages[3]!].map((page) => page.reload()));
  await seated();
  await play(8);
  for (const { problems, close } of [host, ...guests]) {
    expect(problems).toEqual([]);
    await close();
  }
});
