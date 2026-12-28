import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import { launchOptions, startSite } from './table';
import type { manual as Manual } from './manual-page';

declare const manual: typeof Manual;

test.use({
  launchOptions: [
    ({ browserName }, use) => use(launchOptions(browserName)),
    { scope: 'worker' },
  ],
  trace: 'off',
  screenshot: 'off',
  video: 'off',
});
test.setTimeout(60_000);

let site: Awaited<ReturnType<typeof startSite>>;
test.beforeAll(async () => {
  site = await startSite('manual-page.ts');
});
test.afterAll(() => site.stop());
test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

async function setup(browser: Browser, size: number) {
  const players = await Promise.all(
    Array.from({ length: size }, async () => {
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.goto(site.site);
      await page.waitForFunction(() => 'manual' in globalThis);
      return page;
    }),
  );
  const [host, ...guests] = players as [Page, ...Page[]];
  const network = { http: 0, webSocket: 0 };
  for (const page of players) {
    page.on('request', () => network.http++);
    page.on('websocket', () => network.webSocket++);
  }
  await host.evaluate((count) => manual.host(count), size);
  const codes: number[] = [];
  const invites = new Map<number, string>();
  for (const index of guests.keys()) {
    const seat = index + 1;
    invites.set(seat, await host.evaluate((slot) => manual.invite(slot), seat));
  }
  for (const [index, guest] of guests.entries()) {
    const seat = index + 1;
    const invite = invites.get(seat)!;
    invites.delete(seat);
    if (seat === 1)
      expect(
        await host.evaluate((text) => manual.checkInvite(text), invite),
      ).toBe('own-code');
    const answer = await guest.evaluate((text) => manual.guest(text), invite);
    codes.push(invite.length, answer.length);
    if (seat === 1 && size > 2)
      expect(
        await host.evaluate((code) => manual.checkAnswer(2, code), answer),
      ).toBe('foreign-code');
    await host.evaluate(([slot, code]) => manual.answer(slot, code), [
      seat,
      answer,
    ] as const);
    await guest.evaluate(() => manual.confirm());
    expect(
      await host.evaluate(([slot, code]) => manual.checkAnswer(slot, code), [
        seat,
        answer,
      ] as const),
    ).toBe('code-used');
    expect(
      await guest.evaluate((text) => manual.checkInvite(text), invite),
    ).toBe('code-used');
  }
  await host.waitForFunction(() =>
    manual.state.links.every(({ identified }) => identified),
  );
  await host.evaluate(() => manual.start());
  for (const guest of guests) {
    await guest.waitForFunction(() => manual.state.offer?.game === 'toy');
    expect(await guest.evaluate(() => manual.act())).toBe(false);
    await guest.evaluate(() => manual.acceptStart());
  }
  for (const page of players)
    await page.waitForFunction(() => manual.state.status === 'playing');
  return { players, host, guests, network, codes };
}

async function move(players: readonly Page[], revision: number) {
  const turn = await players[0]!.evaluate(() => manual.turn);
  if (turn === null || !players[turn]) throw new Error('No turn');
  expect(await players[turn].evaluate(() => manual.act())).toBe(true);
  for (const player of players)
    await player.waitForFunction(
      (rev) => manual.state.match?.revision === rev,
      revision,
    );
}

for (const size of [2, 3, 4]) {
  test(`manual ${size}-seat match reaches a unanimous result with zero signaling`, async ({
    browser,
    browserName,
  }, info) => {
    test.skip(
      browserName === 'webkit',
      'BLOCKED: Playwright WebKit gathered no candidates in R-08',
    );
    const { players, host, network, codes } = await setup(browser, size);
    for (let revision = 1; revision <= 50; revision++) {
      await move(players, revision);
      const result = await host.evaluate(() => manual.state.match?.result);
      if (!result) continue;
      expect(result.winners).toHaveLength(1);
      for (const page of players) {
        const snapshot = await page.evaluate(() => manual.state);
        expect(snapshot.status).toBe('ended');
        expect(snapshot.match).toMatchObject({
          revision,
          result,
          problem: null,
        });
      }
      expect(network).toEqual({ http: 0, webSocket: 0 });
      await info.attach('code-lengths', {
        body: JSON.stringify(codes),
        contentType: 'application/json',
      });
      return;
    }
    throw new Error('Round did not finish');
  });
}

test('a broken guest link ends all seats without a certified removal', async ({
  browser,
  browserName,
}) => {
  test.skip(
    browserName === 'webkit',
    'BLOCKED: Playwright WebKit gathered no candidates in R-08',
  );
  const { players, host, guests, network } = await setup(browser, 4);
  await move(players, 1);
  await guests[0]!.close();
  for (const page of [host, ...guests.slice(1)]) {
    await page.waitForFunction(() => manual.state.end === 'connection-lost');
    expect(await page.evaluate(() => manual.act())).toBe(false);
    expect(await page.evaluate(() => manual.state.match?.revision)).toBe(1);
  }
  expect(network).toEqual({ http: 0, webSocket: 0 });
});
