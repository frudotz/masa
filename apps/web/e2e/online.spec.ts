import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { launchOptions } from '../../../packages/network/browser/table';
import {
  begin,
  CONNECT,
  enter,
  moveOnce,
  openRoom,
  pieces,
  player,
  playMatch,
  playTavla,
  startProduct,
  stayLocal,
  tavlaSpots,
  type Product,
} from './online';
import { TAVLA_OFFERS } from './matches';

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

test('link, a whole match, rematch and another game', async ({ browser }) => {
  const host = await player(browser);
  const guest = await player(browser, 390);
  const link = await openRoom(host.page, product.site);
  const secret = new URL(link).hash.slice(1).split(/[.;]/)[1]!;
  expect(secret.length).toBeGreaterThan(8);
  await expectNoViolations(host.page);

  await guest.page.goto(link);
  await expect(guest.page.getByTestId('door-form')).toBeVisible();
  // The secret is gone from the address before anybody presses anything.
  expect(new URL(guest.page.url()).hash).toBe('');
  await expect(guest.page.getByTestId('network-choice')).toBeVisible();
  await expectNoViolations(guest.page);
  await enter(guest.page, 'Derya');
  await expect(host.page.getByTestId('room-seats')).toContainText('Derya');
  await expect(guest.page.getByTestId('room-ready')).toBeEnabled(CONNECT);

  const tables = [host.page, guest.page];
  await begin(host.page, guest.page, 'checkers-board');
  await moveOnce(tables);
  await expectNoViolations(guest.page);
  await playMatch(tables);
  for (const page of tables)
    await expect(page.getByTestId('result-reason')).not.toBeEmpty();
  await expectNoViolations(guest.page);

  // Rematch: the host opens the table again, and the other one starts.
  await host.page.getByTestId('result-again').click();
  // This match was played far faster than people play. Over the relay that can use up the minute's
  // allowance of messages, and then the client holds the next one back until the minute is over.
  await expect(guest.page.getByTestId('screen-result')).toContainText(
    'Kurucu',
    { timeout: 65_000 },
  );
  await guest.page.getByTestId('result-again').click();
  await begin(host.page, guest.page, 'checkers-board');
  await expect(
    guest.page.locator('.piece[role="button"]').first(),
  ).toBeVisible();
  await expect(host.page.locator('.piece[role="button"]')).toHaveCount(0);

  await host.page.getByTestId('table-menu').click();
  await host.page.getByTestId('menu-resign').click();
  await host.page.getByTestId('confirm-yes').click();
  for (const page of tables)
    await expect(page.getByTestId('screen-result')).toBeVisible();
  await expect(guest.page.getByTestId('tally')).toBeVisible();

  // Another game, the same people.
  await host.page.getByTestId('result-other').click();
  await host.page.getByTestId('choose-chess').click();
  await guest.page.getByTestId('result-again').click();
  await begin(host.page, guest.page, 'chess-board');

  for (const { messages, problems } of [host, guest]) {
    expect(problems).toEqual([]);
    expect(messages.join('\n')).not.toContain(secret);
    expect(messages.join('\n')).not.toMatch(/content.security.policy/i);
  }
  await guest.close();
  await host.close();
});

test('a guest reloads in the middle of a match and keeps the seat', async ({
  browser,
}) => {
  const host = await player(browser);
  const guest = await player(browser);
  await guest.page.goto(await openRoom(host.page, product.site));
  await enter(guest.page, 'Derya');
  await expect(host.page.getByTestId('room-seats')).toContainText('Derya');
  await begin(host.page, guest.page, 'checkers-board');
  const tables = [host.page, guest.page];
  expect(await moveOnce(tables, 1)).toBe(host.page);
  await expect.poll(() => pieces(guest.page)).toEqual(await pieces(host.page));
  expect(await moveOnce(tables, 2)).toBe(guest.page);
  await expect.poll(() => pieces(host.page)).toEqual(await pieces(guest.page));
  const before = await pieces(guest.page);

  await guest.page.reload();
  await expect(guest.page.getByTestId('checkers-board')).toBeVisible();
  await expect.poll(() => pieces(guest.page)).toEqual(before);
  expect(await moveOnce(tables, 3)).toBe(host.page);
  await expect.poll(() => pieces(guest.page)).toEqual(await pieces(host.page));
  expect(await moveOnce(tables, 4)).toBe(guest.page);
  expect(guest.problems).toEqual([]);
  await guest.close();
  await host.close();
});

test('two players throw and move in Tavla, through a reload to the end', async ({
  browser,
}) => {
  const host = await player(browser);
  const guest = await player(browser, 390);
  await guest.page.goto(await openRoom(host.page, product.site, 'backgammon'));
  await enter(guest.page, 'Derya');
  await expect(host.page.getByTestId('room-seats')).toContainText('Derya');
  await begin(host.page, guest.page, 'tavla-board');
  const tables = [host.page, guest.page];
  const mine = (name: string) => (spot: string) => spot.includes(`: ${name}`);
  // Everybody sees the own home at the lower right, so both hear the same start.
  for (const [page, own] of [
    [host.page, 'Ada'],
    [guest.page, 'Derya'],
  ] as const)
    expect(await tavlaSpots(page)).toContain(`6. hane: ${own}, 5 pul`);

  // The opening, then the winner throws a pair.
  await host.page.getByTestId('tavla-roll').click(CONNECT);
  await guest.page.getByTestId('tavla-roll').click(CONNECT);
  for (let i = 0; i < 40; i++) {
    const rolled = async (page: Page) =>
      (await page.locator('[data-from], [data-target]').count()) > 0;
    if ((await rolled(host.page)) || (await rolled(guest.page))) break;
    for (const page of tables) {
      const roll = page.getByTestId('tavla-roll');
      if (await roll.isVisible()) await roll.click().catch(() => undefined);
    }
    await host.page.waitForTimeout(250);
  }
  const before = await tavlaSpots(guest.page);
  const hint = await guest.page.getByTestId('tavla-hint').innerText();
  await guest.page.reload();
  await expect(guest.page.getByTestId('tavla-board')).toBeVisible(CONNECT);
  await expect.poll(() => tavlaSpots(guest.page), CONNECT).toEqual(before);
  await expect(guest.page.getByTestId('tavla-hint')).toHaveText(hint);

  // A whole match takes minutes at this pace; runtime.test.ts plays one to the last checker.
  await playTavla(tables, 5);
  // Each counts the points from the own side, so compare Derya's stacks by size. The last turn
  // may still be on its way to either table.
  const stacks = async (page: Page) =>
    (await tavlaSpots(page))
      .filter(mine('Derya'))
      .map((spot) => spot.replace(/^\d+\. /, ''))
      .sort();
  await expect(async () =>
    expect(await stacks(host.page)).toEqual(await stacks(guest.page)),
  ).toPass({ timeout: 10_000 });
  await guest.page.getByTestId('table-menu').click();
  await guest.page.getByTestId('menu-resign').click();
  await guest.page.getByTestId('confirm-yes').click();
  for (const page of tables)
    await expect(page.getByTestId('result-reason')).toHaveText(
      'Derya pes etti.',
      CONNECT,
    );
  for (const p of [guest, host]) {
    expect(p.problems).toEqual([]);
    await p.close();
  }
});

test('a scored Tavla match goes on after the guest reloads between games', async ({
  browser,
  browserName,
}) => {
  test.setTimeout(240_000);
  const host = await player(browser);
  const guest = await player(browser, 390);
  const pages = [host.page, guest.page];
  let relayAdvance = 0;
  try {
    const invite = await openRoom(host.page, product.site, 'backgammon');
    await host.page.getByTestId('rule-target-5').check();
    await host.page.getByTestId('rule-mars-3').check();
    await guest.page.goto(invite);
    await enter(guest.page, 'Derya');
    await expect(host.page.getByTestId('room-seats')).toContainText('Derya');
    await begin(host.page, guest.page, 'tavla-board');
    await Promise.all(pages.map((page) => page.clock.install()));

    let presses = 0;
    const next = host.page.getByTestId('tavla-next');
    const press = async () => {
      const ready = pages.map((page) => page.locator(TAVLA_OFFERS));
      const counts = await Promise.all(ready.map((offers) => offers.count()));
      const index = counts.findIndex((count) => count > 0);
      if (index >= 0)
        await ready[index]!.nth((presses * 7 + 3) % counts[index]!)
          .click({ timeout: 2_000 })
          .catch(() => undefined);
      presses++;
      await Promise.all(pages.map((page) => page.clock.runFor(1000)));
      // On this host WebKit plays through the relay. Advance the test clocks at
      // the same pace as the workerd match tests so a real minute need not pass.
      if (browserName === 'webkit' && presses % 24 === 0) {
        relayAdvance += 61_000;
        await product.lab.advance(61_000);
        await Promise.all(pages.map((page) => page.clock.fastForward(61_000)));
      }
    };

    // One game is worth at most three points, so the match to five goes on. The dice decide how
    // long a whole match takes; runtime.test.ts and the bots play it to the last point.
    while (!(await next.isVisible()) && presses < 2500) await press();
    const over = guest.page.getByTestId('turn');
    const scores = pages.map((page) => page.getByTestId('tavla-score'));
    await expect(over).toHaveText('Oyun bitti', CONNECT);
    // Each reads the own points first.
    const before = await Promise.all(scores.map((score) => score.innerText()));
    await guest.page.reload();
    await expect(over).toHaveText('Oyun bitti', CONNECT);
    await expect(scores[1]!).toHaveText(before[1]!);

    await next.click(CONNECT);
    await expect(next).toBeHidden(CONNECT);
    await expect(over).not.toHaveText('Oyun bitti', CONNECT);
    const opening = await tavlaSpots(guest.page);
    const enough = presses + 200;
    while ((await tavlaSpots(guest.page)).join() === opening.join()) {
      expect(presses, 'the second game moves').toBeLessThan(enough);
      await press();
    }
    for (const [i, score] of scores.entries())
      await expect(score).toHaveText(before[i]!);
    expect(host.problems).toEqual([]);
    expect(guest.problems).toEqual([]);
  } finally {
    await guest.close();
    await host.close();
    if (relayAdvance) await product.lab.advance(-relayAdvance);
  }
});

test('a knock by code is let in or turned away', async ({ browser }) => {
  const host = await player(browser);
  await openRoom(host.page, product.site);
  const code = await host.page.getByTestId('room-code').innerText();
  const knock = async (name: string) => {
    const visitor = await player(browser, 390);
    await visitor.page.goto(product.site);
    await visitor.page.getByTestId('home-code-input').fill(code);
    await visitor.page.getByTestId('home-code-submit').click();
    await enter(visitor.page, name);
    await expect(visitor.page.getByTestId('door-waiting')).toBeVisible();
    await expect(host.page.getByTestId('room-knock')).toContainText(name);
    return visitor;
  };

  const turnedAway = await knock('Nazlı');
  await host.page.getByTestId('knock-turn-away').click();
  await expect(turnedAway.page.getByTestId('door-refused')).toBeVisible();
  await expectNoViolations(turnedAway.page);
  await expect(host.page.getByTestId('room-seats')).not.toContainText('Nazlı');

  const letIn = await knock('Derya');
  await host.page.getByTestId('knock-let-in').click();
  await expect(letIn.page.getByTestId('room-ready')).toBeEnabled(CONNECT);
  await expect(host.page.getByTestId('room-seats')).toContainText('Derya');

  // Leaving frees the seat.
  await letIn.page.getByTestId('room-leave').click();
  await expect(host.page.getByTestId('room-seats')).not.toContainText('Derya');
  await turnedAway.close();
  await letIn.close();
  await host.close();
});

test('no room is made before it is asked for, and bots work without the service', async ({
  browser,
}) => {
  // Playwright cannot hold back requests of a WebKit page that a service worker controls.
  const alone = await player(browser, 1280, 'block');
  const asked: string[] = [];
  await alone.page.context().route(`${product.service}/**`, (route) => {
    asked.push(route.request().url());
    return route.abort();
  });
  await alone.page.goto(`${product.site}/play/checkers`);
  await expect(alone.page.getByTestId('room-invite')).toBeVisible();
  expect(
    await alone.page
      .locator('meta[http-equiv="Content-Security-Policy"]')
      .getAttribute('content'),
  ).toContain(
    `connect-src 'self' ${product.service} ${product.service.replace('http', 'ws')};`,
  );
  await alone.page.getByTestId('room-start').click();
  await expect(alone.page.getByTestId('checkers-board')).toBeVisible();
  await alone.page.locator('.piece[role="button"]').first().click();
  await alone.page.locator('[data-target]').first().click();
  // The bot answers.
  await expect(
    alone.page.locator('.piece[role="button"]').first(),
  ).toBeVisible();
  expect(asked, 'playing alone asks the service for nothing').toEqual([]);

  await alone.page.goto(`${product.site}/play/checkers`);
  await expect(alone.page.locator('html')).toHaveAttribute(
    'data-preferences-saved',
    'true',
  );
  if (await alone.page.getByTestId('invite-name').count())
    await alone.page.getByTestId('invite-name').fill('Ada');
  await alone.page.getByTestId('room-invite').click();
  await expect(alone.page.getByTestId('room-error')).toBeVisible();
  expect(asked.length).toBeGreaterThan(0);
  await alone.page.getByTestId('room-continue').click();
  await expect(alone.page.getByTestId('checkers-board')).toBeVisible();
  expect(alone.problems).toEqual([]);
  await alone.close();
});

test('an overfilled lobby shows every player and lets the host free a seat', async ({
  browser,
  browserName,
}) => {
  const LINKED = /Doğrudan|Aktarma/;
  const host = await player(browser);
  const guest = await player(browser);
  const extra = await player(browser);
  try {
    const link = await openRoom(host.page, product.site);
    await guest.page.goto(link);
    await enter(guest.page, 'Derya');
    await expect(host.page.getByTestId('room-seats')).toContainText('Derya');
    await expect(host.page.getByTestId('connection-state')).toContainText(
      LINKED,
      CONNECT,
    );
    // The buttons must stay where they are while somebody is being linked.
    await host.page.evaluate(() => {
      const places = new Set<number>();
      Object.assign(window, { places });
      const look = () => {
        const button = document.querySelector(
          '[data-testid="room-remove-player"]',
        );
        if (button) places.add(Math.round(button.getBoundingClientRect().top));
        requestAnimationFrame(look);
      };
      look();
    });
    await extra.page.goto(link);
    await enter(extra.page, 'Nazlı');

    await expect(host.page.getByTestId('room-seats')).toHaveAccessibleName(
      /Derya.*Nazlı/,
    );
    await expect(host.page.getByTestId('room-start')).toBeDisabled();
    await expect(host.page.getByTestId('room-over-capacity')).toBeVisible();
    await expect(host.page.getByTestId('connection-state')).toContainText(
      LINKED,
      CONNECT,
    );
    // WebKit here always needs the relay, which is said in a note of several lines.
    const places = await host.page.evaluate(() => [
      ...(window as unknown as { places: Set<number> }).places,
    ]);
    if (browserName !== 'webkit') expect(places).toHaveLength(1);
    await host.page
      .getByTestId('room-remove-player')
      .filter({ hasText: 'Nazlı' })
      .click();
    await expect(host.page.getByTestId('room-over-capacity')).toHaveCount(0);
    await begin(host.page, guest.page, 'checkers-board');
  } finally {
    await Promise.all([extra.close(), guest.close(), host.close()]);
  }
});

test('two players continue a card match after a guest disconnects', async ({
  browser,
}) => {
  const host = await player(browser);
  const guest = await player(browser, 390);
  const lost = await player(browser);
  const link = await openRoom(host.page, product.site, 'color-cards');
  for (const [page, name] of [
    [guest.page, 'Derya'],
    [lost.page, 'Can'],
  ] as const) {
    await page.goto(link);
    await enter(page, name);
    await expect(host.page.getByTestId('room-seats')).toContainText(name);
  }
  await lost.page.getByTestId('room-ready').click(CONNECT);
  await begin(host.page, guest.page, 'cards-hand');
  await expect(lost.page.getByTestId('cards-hand')).toBeVisible(CONNECT);
  // Keep the returning player’s storage in memory only.
  const url = lost.page.url();
  const storageState = await lost.page
    .context()
    .storageState({ indexedDB: true });
  await lost.close();
  // First detect the disconnect, then wait for the 30-second return window.
  await expect(host.page.locator('[data-status="away"]')).toBeVisible(CONNECT);
  const choice = host.page.getByTestId('note-continue');
  await expect(choice).toHaveText('Can olmadan devam et', { timeout: 39_000 });
  await choice.click();
  await expect(host.page.getByTestId('table-note')).toContainText(
    'Diğerlerinin onayı bekleniyor.',
  );
  await guest.page.getByTestId('note-continue').click();
  const pages = [host.page, guest.page];
  for (const page of pages) {
    const rival = page.getByTestId('rival-2');
    await expect(rival).toContainText('Maç dışı', CONNECT);
    await expect(rival.locator('use')).toHaveCount(0);
    await expect(rival).not.toHaveAttribute('aria-current', 'true');
    await expect(page.getByTestId('table-note')).toBeHidden();
  }
  // A draw and a pass alternate turns regardless of the shuffled cards.
  for (let turn = 0; turn < 3; turn++) {
    const page = pages[turn % 2]!;
    const hand = page.getByTestId('cards-hand').locator('li');
    const before = await hand.count();
    await page.getByTestId('cards-deck').click(CONNECT);
    await expect(hand).toHaveCount(before + 1, CONNECT);
    const pass = page.getByTestId('cards-pass');
    const next = pages[(turn + 1) % 2]!.getByTestId('cards-deck');
    await expect
      .poll(
        async () => (await pass.isVisible()) || (await next.isEnabled()),
        CONNECT,
      )
      .toBe(true);
    if (await pass.isVisible()) await pass.click();
  }
  const context = await browser.newContext({ storageState, locale: 'tr-TR' });
  await stayLocal(context);
  const back = await context.newPage();
  await back.goto(url);
  await expect(back.getByTestId('note-room')).toBeVisible(CONNECT);
  await expect(back.getByTestId('cards-hand')).toHaveCount(0);
  await back.getByTestId('note-room').click();
  await expect(back.getByTestId('room-seats')).toBeVisible(CONNECT);
  await expect(back.getByTestId('room-to-table')).toHaveCount(0);
  await context.close();
  for (const p of [guest, host]) {
    expect(p.problems).toEqual([]);
    await p.close();
  }
});

test('seated chat follows the room, stays plain text and respects local mute', async ({
  browser,
  browserName,
}) => {
  const a = await player(browser);
  const b = await player(browser, 390);
  const host = a.page,
    guest = b.page;
  const toggle = (page: Page) => page.getByTestId('chat-toggle').click();
  const log = (page: Page) => page.getByTestId('chat-log');
  const send = async (page: Page, text: string) => {
    const field = page.getByTestId('chat-input');
    await field.fill(text);
    await field.press('Enter');
    await expect(field).toHaveValue('');
  };
  const shot = async (page: Page, state: string) => {
    const dir = process.env['P11_SHOTS'];
    if (dir && browserName === 'chromium')
      await page.screenshot({
        path: dir + '/' + page.viewportSize()!.width + '-' + state + '.png',
      });
  };
  try {
    await host.goto(product.site + '/play/checkers');
    await expect(host.getByTestId('invite-name')).toBeVisible();
    await expect(host.getByTestId('room-invite')).toBeDisabled();
    await guest.goto(await openRoom(host, product.site));
    await enter(guest, 'Derya');
    await expect(guest.getByTestId('room-ready')).toBeEnabled(CONNECT);
    await toggle(host);
    const literal = '<img src=x onerror=alert(1)> https://example.org';
    await send(host, literal);
    await expect(guest.getByTestId('chat-unread')).toBeVisible();
    await toggle(guest);
    await expect(log(guest)).toContainText(literal);
    await expect(log(guest).locator('img,a')).toHaveCount(0);
    await send(guest, 'Merhaba!');
    await expect(log(host)).toContainText('Merhaba!');
    await expectNoViolations(guest);
    await begin(host, guest, 'checkers-board');
    if (process.env['P11_SHOTS'])
      await expect(host.getByText('Link kopyalandı.')).toBeHidden({
        timeout: 10000,
      });
    for (const page of [host, guest]) await shot(page, 'closed');
    for (const [writer, reader] of [
      [host, guest],
      [guest, host],
    ] as const) {
      await toggle(writer);
      await expect(log(writer)).toContainText('Merhaba!');
      await shot(writer, 'open');
      await send(writer, 'İyi oyunlar');
      await toggle(writer);
      await expect(reader.getByTestId('chat-unread')).toBeVisible();
      await shot(reader, 'unread');
    }
    await toggle(host);
    await expect(host.getByTestId('chat-unread')).toHaveCount(0);
    await host.getByTestId('chat-mute').click();
    await toggle(guest);
    await guest.setViewportSize({ width: 360, height: 640 });
    const board = await guest.getByTestId('checkers-board').boundingBox();
    const panel = await guest.getByTestId('chat-panel').boundingBox();
    expect(panel!.y + panel!.height).toBeLessThanOrEqual(board!.y);
    await send(guest, 'Sessiz');
    await expectNoViolations(guest);
    await toggle(guest);
    await toggle(host);
    await moveOnce([host, guest]);
    await toggle(host);
    await expect(log(host)).not.toContainText('Sessiz');
    await toggle(host);
    await host.getByTestId('table-menu').click();
    await host.getByTestId('menu-resign').click();
    await host.getByTestId('confirm-yes').click();
    await expect(guest.getByTestId('screen-result')).toBeVisible();
    await toggle(guest);
    await toggle(host);
    await send(host, 'Rövanş?');
    await expect(log(guest)).toContainText('Rövanş?');
    expect([...a.problems, ...b.problems]).toEqual([]);
  } finally {
    await a.close();
    await b.close();
  }
});

test('chat respects settings and stays clear of a shared card table on small phones', async ({
  browser,
}) => {
  const host = await player(browser, 390);
  const guest = await player(browser, 390);
  try {
    await host.page.goto(product.site + '/settings');
    await expect(host.page.locator('html')).toHaveAttribute(
      'data-preferences-saved',
      'true',
    );
    await host.page.getByTestId('settings-chat').uncheck();
    await expect(host.page.locator('html')).toHaveAttribute(
      'data-preferences-saved',
      'true',
    );
    await guest.page.goto(
      await openRoom(host.page, product.site, 'color-cards'),
    );
    await enter(guest.page, 'Ekin');
    await expect(guest.page.getByTestId('room-ready')).toBeEnabled(CONNECT);
    await expect(host.page.getByTestId('chat-toggle')).toHaveCount(0);
    await begin(host.page, guest.page, 'cards-hand');
    await expect(host.page.getByTestId('chat-toggle')).toHaveCount(0);
    const page = guest.page;
    const toggle = page.getByTestId('chat-toggle');
    for (const [width, height] of [
      [390, 844],
      [360, 640],
    ] as const) {
      await page.setViewportSize({ width, height });
      await toggle.press('Enter');
      await expect(page.getByTestId('chat-input')).toBeFocused();
      const panel = await page.getByTestId('chat-panel').boundingBox();
      const hand = await page.getByTestId('cards-hand').boundingBox();
      expect(panel!.y + panel!.height).toBeLessThanOrEqual(hand!.y);
      await page.getByTestId('chat-input').press('Escape');
      await expect(toggle).toBeFocused();
      await expect(page.getByTestId('cards-hand')).toBeInViewport();
    }
  } finally {
    await host.close();
    await guest.close();
  }
});
