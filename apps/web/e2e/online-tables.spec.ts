import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { launchOptions } from '../../../packages/network/browser/table';
import {
  begin,
  CONNECT,
  enter,
  openRoom,
  player,
  startProduct,
  type Product,
} from './online';
import {
  okey101Advice,
  okey101Asks,
  okey101Do,
  BATAK_OFFERS,
  okeyAdvice,
  okeyAsks,
  okeyDo,
  pistiAdvice,
  pistiAsks,
} from './matches';

test.use({
  launchOptions: [
    ({ browserName }, use) => use(launchOptions(browserName)),
    { scope: 'worker' },
  ],
});
// One build and one local service for the whole file.
test.describe.configure({ mode: 'default' });
test.setTimeout(180_000);

let product: Product;
test.beforeAll(async () => {
  product = await startProduct();
});
test.afterAll(() => product?.stop());

async function expectNoViolations(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .setLegacyMode()
    .analyze();
  expect(violations, JSON.stringify(violations, null, 1)).toEqual([]);
}

/** Anybody may start the next hand, so the button can go away before it is pressed: then false. */
const nextHand = (page: Page, button: string): Promise<boolean> =>
  page
    .getByTestId(button)
    .click({ timeout: 5_000 })
    .then(
      () => true,
      () => false,
    );

test('two people and two bots play Okey, through a reload, until one leaves for good', async ({
  browser,
}) => {
  const host = await player(browser);
  const guest = await player(browser, 390);
  await guest.page.goto(await openRoom(host.page, product.site, 'okey'));
  await expect(guest.page.getByTestId('trust-note')).toContainText('Taşları');
  await enter(guest.page, 'Derya');
  const seats = host.page.getByTestId('room-seats');
  await expect(seats).toContainText('Derya');
  await expect(seats).toContainText('bot');
  await expect(host.page.getByTestId('room-bots-fill')).toBeVisible();
  await expectNoViolations(host.page);
  await begin(host.page, guest.page, 'okey-rack');

  const tables = [host.page, guest.page];
  /** Everybody sees the same corners. */
  const corners = (page: Page) =>
    page
      .locator('[data-corner]')
      .evaluateAll((all) =>
        all
          .map(
            (corner) =>
              corner.getAttribute('data-corner') +
              ':' +
              [...corner.querySelectorAll('[data-thrown]')].map((tile) =>
                tile.getAttribute('data-thrown'),
              ),
          )
          .sort(),
      );
  const play = async (presses: number) => {
    for (let made = 0, tries = 0; made < presses; tries++) {
      if (tries > 1500) throw new Error(`Only ${made} presses`);
      for (const page of tables) {
        const asks = await okeyAsks(page);
        if (!asks) continue;
        if (asks === 'deal') {
          if (!(await nextHand(page, 'okey-next'))) continue;
        } else await okeyDo(page, await okeyAdvice(page));
        await expect.poll(() => okeyAsks(page)).not.toBe(asks);
        made++;
      }
      await host.page.waitForTimeout(20);
    }
  };
  await play(9);
  // The host has thrown first and then drawn: it is asked again after both bots have played.
  await expect
    .poll(async () => (await Promise.all(tables.map(okeyAsks))).join(''))
    .not.toBe('');
  await expect
    .poll(() => corners(guest.page))
    .toEqual(await corners(host.page));
  await expect(guest.page.getByTestId('okey-rival-1')).toContainText(
    'Masa Bot 1',
  );

  const rack = () =>
    guest.page
      .getByTestId('okey-tile')
      .evaluateAll((all) => all.map((tile) => tile.getAttribute('data-tile')));
  const before = await rack();
  await guest.page.reload();
  await expect(guest.page.getByTestId('okey-rack')).toBeVisible();
  expect(await rack()).toEqual(before);
  await play(4);

  await guest.page.getByTestId('table-menu').click();
  await guest.page.getByTestId('menu-leave').click();
  await guest.page.getByTestId('confirm-yes').click();
  await expect(host.page.getByTestId('result-reason')).toContainText(
    'dört kişiyle',
    { timeout: 30_000 },
  );
  for (const { problems } of [host, guest]) expect(problems).toEqual([]);
  await guest.close();
  await host.close();
});

test('two people and two bots play 101 with sets on the cloth, through a reload, until one leaves', async ({
  browser,
}) => {
  const host = await player(browser);
  const guest = await player(browser, 390);
  await guest.page.goto(await openRoom(host.page, product.site, 'okey-101'));
  await enter(guest.page, 'Derya');
  await begin(host.page, guest.page, 'okey-101-rack');

  const tables = [host.page, guest.page];
  /** Everything on the cloth, the same for everybody. */
  const cloth = (page: Page) =>
    page.evaluate(() => ({
      corners: [...document.querySelectorAll('[data-corner]')]
        .map(
          (corner) =>
            corner.getAttribute('data-corner') +
            ':' +
            [...corner.querySelectorAll('[data-thrown]')].map((tile) =>
              tile.getAttribute('data-thrown'),
            ),
        )
        .sort(),
      rows: [...document.querySelectorAll('[data-row]')]
        .map((row) =>
          ['row', 'owner', 'tiles', 'faces']
            .map((name) => row.getAttribute(`data-${name}`))
            .join(':'),
        )
        .sort(),
      stock: document.querySelector('[data-stock]')?.getAttribute('data-stock'),
    }));
  const rack = (page: Page) =>
    page
      .getByTestId('okey-101-tile')
      .evaluateAll((all) => all.map((tile) => tile.getAttribute('data-tile')));
  const seen = async (page: Page) =>
    JSON.stringify([
      await okey101Asks(page),
      (await rack(page)).sort(),
      (await cloth(page)).rows,
    ]);
  /** Goes on until `done`, with the moves of a bot. */
  const play = async (done: (made: number) => Promise<boolean>) => {
    for (let made = 0, tries = 0; !(await done(made)); tries++) {
      if (tries > 1500) throw new Error(`Only ${made} moves`);
      for (const page of tables) {
        const asks = await okey101Asks(page);
        if (!asks) continue;
        const before = await seen(page);
        if (asks === 'deal') {
          if (!(await nextHand(page, 'okey-101-next'))) continue;
        } else await okey101Do(page, await okey101Advice(page));
        await expect.poll(() => seen(page)).not.toBe(before);
        made++;
      }
      await host.page.waitForTimeout(20);
    }
  };
  // Until somebody has opened, whoever it is. A hand can be over right then: on with the next one.
  const asked = async () =>
    (await Promise.all(tables.map(okey101Asks))).join('');
  do {
    await play(
      async (made) =>
        made > 5 && (await host.page.locator('[data-row]').count()) > 2,
    );
    // Two bots with much to lay need more than 5 s: they show every move.
    await expect.poll(asked, { timeout: 20_000 }).not.toBe('');
  } while ((await asked()).includes('deal'));
  // One table may still be showing the last move of a bot, so both are read anew each time.
  await expect
    .poll(async () => {
      const [one, two] = await Promise.all(tables.map(cloth));
      return JSON.stringify(one) === JSON.stringify(two);
    })
    .toBe(true);

  // The button of the chat covers nothing.
  for (const page of tables) {
    const chat = (await page.getByTestId('chat-toggle').boundingBox())!;
    const covered = await page.evaluate(
      ({ x, y, width, height }) =>
        [
          ...document.querySelectorAll(
            '[data-corner], [data-row], [data-pile], [data-testid^="okey-101-rival"], .tools, .calls, .slip',
          ),
        ]
          .map((item) => ({ item, box: item.getBoundingClientRect() }))
          .filter(
            ({ box }) =>
              box.width > 0 &&
              box.left < x + width &&
              box.right > x &&
              box.top < y + height &&
              box.bottom > y,
          )
          .map(({ item }) => item.outerHTML.slice(0, 120)),
      chat,
    );
    expect(covered).toEqual([]);
  }

  const before = await rack(guest.page);
  const lying = await cloth(guest.page);
  await guest.page.reload();
  await expect(guest.page.getByTestId('okey-101-rack')).toBeVisible();
  expect(await rack(guest.page)).toEqual(before);
  await expect.poll(() => cloth(guest.page)).toEqual(lying);
  await play(async (made) => made >= 4);

  await guest.page.getByTestId('table-menu').click();
  await guest.page.getByTestId('menu-leave').click();
  await guest.page.getByTestId('confirm-yes').click();
  await expect(host.page.getByTestId('result-reason')).toContainText(
    'dört kişiyle',
    { timeout: 30_000 },
  );
  for (const { problems } of [host, guest]) expect(problems).toEqual([]);
  await guest.close();
  await host.close();
});

/** Both see the same pile and the same heaps. */
const middle = (page: Page) =>
  page.evaluate(() =>
    ['pisti-pile', 'pisti-heap-0', 'pisti-heap-1', 'pisti-stock'].map((id) => {
      const item = document.querySelector(`[data-testid="${id}"]`);
      return [
        id,
        item?.getAttribute('data-top') ?? null,
        item?.getAttribute('aria-label')?.match(/\d+ kart/)?.[0] ?? null,
      ];
    }),
  );
async function playPistiOnline(
  tables: readonly Page[],
  presses: number,
): Promise<void> {
  for (let made = 0, tries = 0; made < presses; tries++) {
    if (tries > 1500) throw new Error(`Only ${made} presses`);
    for (const page of tables) {
      const asks = await pistiAsks(page);
      if (!asks) continue;
      if (asks === 'deal') {
        if (!(await nextHand(page, 'pisti-next'))) continue;
      } else
        await page.locator(`[data-card="${await pistiAdvice(page)}"]`).click();
      await expect.poll(() => pistiAsks(page)).not.toBe(asks);
      made++;
    }
    await tables[0]!.waitForTimeout(20);
  }
  // Somebody is asked again once everything has been shown.
  await expect
    .poll(async () => (await Promise.all(tables.map(pistiAsks))).join(''))
    .not.toBe('');
  await expect
    .poll(async () => (await Promise.all(tables.map(middle))).map(String))
    .toEqual(Array(tables.length).fill(String(await middle(tables[0]!))));
}
const pistiHand = (page: Page) =>
  page
    .getByTestId('pisti-card')
    .evaluateAll((all) => all.map((card) => card.getAttribute('data-card')));

test('resigning right after a reload still counts', async ({ browser }) => {
  const host = await player(browser);
  const guest = await player(browser, 390);
  await guest.page.goto(await openRoom(host.page, product.site, 'pisti'));
  await enter(guest.page, 'Derya');
  await begin(host.page, guest.page, 'pisti-hand');
  await guest.page.reload();
  await guest.page.getByTestId('table-menu').click();
  await guest.page.getByTestId('menu-resign').click();
  await guest.page.getByTestId('confirm-yes').click();
  for (const { page } of [host, guest])
    await expect(page.getByTestId('screen-result')).toBeVisible(CONNECT);
  for (const { problems, close } of [host, guest]) {
    expect(problems).toEqual([]);
    await close();
  }
});

test('resigning while the table is still opening counts', async ({
  browser,
}) => {
  const host = await player(browser);
  const guest = await player(browser, 390, 'block');
  await guest.page.goto(await openRoom(host.page, product.site, 'pisti'));
  await enter(guest.page, 'Derya');
  await begin(host.page, guest.page, 'pisti-hand');
  // A slow phone: the menu is there well before the match.
  await guest.page.route(/assets\/runtime.*\.js/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    await route.continue();
  });
  await guest.page.reload();
  await guest.page.getByTestId('table-menu').click();
  await guest.page.getByTestId('menu-resign').click();
  await guest.page.getByTestId('confirm-yes').click();
  await expect(guest.page.getByTestId('pisti-hand')).toBeHidden();
  for (const { page } of [host, guest])
    await expect(page.getByTestId('screen-result')).toBeVisible(CONNECT);
  for (const { problems, close } of [host, guest]) {
    expect(problems).toEqual([]);
    await close();
  }
});

test('two people play Pişti by themselves, through a hand and a reload', async ({
  browser,
}) => {
  const host = await player(browser);
  const guest = await player(browser, 390);
  await guest.page.goto(await openRoom(host.page, product.site, 'pisti'));
  await expect(guest.page.getByTestId('trust-note')).toContainText('Kartları');
  await enter(guest.page, 'Derya');
  await expect(host.page.getByTestId('room-seats')).toContainText('Derya');
  await expectNoViolations(host.page);
  await begin(host.page, guest.page, 'pisti-hand');
  const tables = [host.page, guest.page];
  await expect(guest.page.getByTestId('pisti-rival-2')).toHaveCount(0);
  await playPistiOnline(tables, 5);

  const before = await pistiHand(guest.page);
  await guest.page.reload();
  await expect(guest.page.getByTestId('pisti-hand')).toBeVisible();
  expect(await pistiHand(guest.page)).toEqual(before);
  await expectNoViolations(guest.page);
  // 48 cards and the next deal.
  await playPistiOnline(tables, 46);
  await expect(guest.page.getByTestId('pisti-sheet')).toBeVisible();

  await guest.page.getByTestId('table-menu').click();
  await guest.page.getByTestId('menu-resign').click();
  await guest.page.getByTestId('confirm-yes').click();
  for (const page of tables)
    await expect(page.getByTestId('screen-result')).toBeVisible();
  for (const { problems, close } of [host, guest]) {
    expect(problems).toEqual([]);
    await close();
  }
});

test('three people play Pişti with a bot, and the match waits when one leaves', async ({
  browser,
}) => {
  const host = await player(browser);
  const guests = [await player(browser, 390), await player(browser)];
  const link = await openRoom(host.page, product.site, 'pisti');
  for (const [i, { page }] of guests.entries()) {
    const name = ['Derya', 'Nazlı'][i]!;
    await page.goto(link);
    await enter(page, name);
    await expect(host.page.getByTestId('room-seats')).toContainText(name);
  }
  for (const { page } of guests) await page.getByTestId('room-ready').click();
  await host.page.getByTestId('room-start').click();
  const tables = [host, ...guests].map(({ page }) => page);
  for (const page of tables)
    await expect(page.getByTestId('pisti-hand')).toBeVisible(CONNECT);
  // Nazlı sits opposite the host, the bot opposite Derya.
  await expect(host.page.getByTestId('pisti-rival-2')).toContainText('Nazlı');
  await expect(host.page.getByTestId('pisti-rival-3')).toContainText(
    'Masa Bot',
  );
  await playPistiOnline(tables, 8);
  await host.page.reload();
  await expect(host.page.getByTestId('pisti-hand')).toBeVisible(CONNECT);
  await playPistiOnline(tables, 4);

  await guests[1]!.page.getByTestId('table-menu').click();
  await guests[1]!.page.getByTestId('menu-leave').click();
  await guests[1]!.page.getByTestId('confirm-yes').click();
  // Nobody can play on for Nazlı: the table waits, and says until when.
  for (const { page } of [host, guests[0]!]) {
    await expect(page.locator('[data-status="away"]')).toContainText(
      'maç sonuçsuz biter',
      CONNECT,
    );
    await expect(page.getByTestId('note-continue')).toHaveCount(0);
  }
  for (const { problems, close } of [host, ...guests]) {
    expect(problems).toEqual([]);
    await close();
  }
});

test('Batak seats two people opposite, preserves cards and trump through a reload', async ({
  browser,
}) => {
  const host = await player(browser);
  const guest = await player(browser, 390);
  await guest.page.goto(await openRoom(host.page, product.site, 'batak'));
  await expect(guest.page.getByTestId('trust-note')).toContainText('Kartları');
  await enter(guest.page, 'Derya');
  await begin(host.page, guest.page, 'batak-hand');
  const pages = [host.page, guest.page];
  await expect(host.page.getByTestId('batak-rival-2')).toContainText('Derya');
  for (const i of [1, 3])
    await expect(guest.page.getByTestId('batak-rival-' + i)).toContainText(
      'Masa Bot',
    );
  for (const [width, height] of [
    [320, 640],
    [844, 390],
    [390, 844],
  ] as const) {
    await guest.page.setViewportSize({ width, height });
    const toggle = guest.page.getByTestId('chat-toggle');
    await expect(toggle).toBeVisible();
    await expect
      .poll(() =>
        toggle.evaluate((button) => {
          const a = button.getBoundingClientRect();
          const others = document.querySelectorAll(
            '[data-seat], [data-testid="batak-sheet"], [data-testid="table-menu"], [data-testid="batak-hand"], .round',
          );
          return Array.from(others).every((other) => {
            const b = other.getBoundingClientRect();
            return (
              a.right <= b.left ||
              a.left >= b.right ||
              a.bottom <= b.top ||
              a.top >= b.bottom
            );
          });
        }),
      )
      .toBe(true);
  }
  const cards = () =>
    guest.page
      .locator('[data-card]')
      .evaluateAll((all) => all.map((c) => c.getAttribute('data-card')));
  async function playUntil(remaining: number) {
    for (let step = 0; step < 25; step++) {
      await expect
        .poll(
          async () =>
            (
              await Promise.all(
                pages.map((p) => p.locator(BATAK_OFFERS).count()),
              )
            ).some(Boolean),
          { timeout: 15000 },
        )
        .toBe(true);
      if ((await cards()).length <= remaining) return;
      for (const page of pages) {
        const move = page.locator(BATAK_OFFERS).first();
        if (await move.count()) {
          await move.click();
          await expect(move).toHaveCount(0);
          break;
        }
      }
    }
    throw new Error('No guest play');
  }
  await playUntil(11);
  const before = await cards();
  const contract = guest.page.getByTestId('batak-contract');
  const shown = await contract.textContent();
  await guest.page.reload();
  await expect(contract).toHaveText(shown!, CONNECT);
  expect(await cards()).toEqual(before);
  await expectNoViolations(guest.page);
  await playUntil(9);
  await guest.page.getByTestId('table-menu').click();
  await guest.page.getByTestId('menu-resign').click();
  await guest.page.getByTestId('confirm-yes').click();
  for (const { page, problems, close } of [host, guest]) {
    await expect(page.getByTestId('result-reason')).toContainText('Derya');
    expect(problems).toEqual([]);
    await close();
  }
});
