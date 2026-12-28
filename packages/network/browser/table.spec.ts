import { expect, test } from '@playwright/test';
import type { Lab } from '../../../workers/signaling/test/lab';
import {
  finish,
  launchOptions,
  move,
  sitDown,
  startSite,
  tryToMove,
} from './table';
import type { Player, Site } from './table';
import type { Way } from './page';

/**
 * Real browser engines, the real Worker on local workerd and loopback. This proves the code, not
 * that a direct link works between two networks or on a phone.
 */
test.use({
  launchOptions: [
    ({ browserName }, use) => use(launchOptions(browserName)),
    { scope: 'worker' },
  ],
});
test.setTimeout(90_000);

let site: Site;
let lab: Lab | null = null;
test.beforeAll(async () => {
  site = await startSite();
});
test.afterAll(() => site.stop());
test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
  await lab?.stop();
  lab = null;
});

const NO_CANDIDATES =
  'BLOCKED: Playwright WebKit gathers no ICE candidates here (R-02)';
type Start = Parameters<typeof sitDown>;
async function start(
  browser: Start[0],
  size: number,
  way: Way,
): Promise<Player[]> {
  const table = await sitDown(browser, site, size, way);
  lab = table.lab;
  const mode = way === 'direct' ? 'direct' : 'relay';
  for (const player of table.players) await player.until({ mode });
  return table.players;
}
const same = (matches: Awaited<ReturnType<typeof finish>>) => {
  const [{ result, revision }] = matches as [(typeof matches)[0]];
  expect(result?.winners).toHaveLength(1);
  for (const match of matches)
    expect(match).toMatchObject({ result, revision, problem: null });
};

for (const size of [2, 4])
  test(`${size} seats play to the result over direct links`, async ({
    browser,
    browserName,
  }) => {
    test.skip(browserName === 'webkit', NO_CANDIDATES);
    const players = await start(browser, size, 'direct');
    same(await finish(players));
  });

test('a direct match ends properly although the room service dies', async ({
  browser,
  browserName,
}) => {
  test.skip(browserName === 'webkit', NO_CANDIDATES);
  const players = await start(browser, 3, 'direct');
  await move(players);
  await lab!.stop();
  lab = null;
  await players[1]!.page.waitForFunction(
    () => table.now.service?.state !== 'open',
  );
  same(await finish(players));
  expect((await players[1]!.now()).service?.state).not.toBe('open');
});

test('two seats play to the result over the relay', async ({ browser }) => {
  const players = await start(browser, 2, 'relay');
  same(await finish(players));
});

test('a blocked network gets the relay', async ({ browser }) => {
  const players = await start(browser, 2, 'blocked');
  await move(players);
  await move(players);
});

for (const way of ['direct', 'relay'] as const)
  test(`the host reloads in the middle of moves, ${way}`, async ({
    browser,
    browserName,
  }) => {
    test.skip(way === 'direct' && browserName === 'webkit', NO_CANDIDATES);
    const players = await start(browser, 3, way);
    const [host] = players as [Player];
    // The page goes away at different moments between the action and the last vote.
    for (const delay of [0, 15, 40]) {
      const moves = players.map(({ page }) =>
        page.evaluate(tryToMove).catch(() => false),
      );
      await new Promise((resolve) => setTimeout(resolve, delay));
      await host.reload();
      await Promise.all(moves);
      await Promise.all(
        players.map((player) => player.until({ status: 'playing' })),
      );
      await move(players);
      for (const player of players) await player.until({ mode: way });
    }
    const all = await Promise.all(players.map((player) => player.now()));
    const revisions = all.map(({ match }) => match!.revision);
    expect(new Set(revisions).size).toBe(1);
    // Two moves in each round, at most. A move the host lost before storing it is not repeated.
    expect(revisions[0]).toBeGreaterThanOrEqual(3);
    expect(revisions[0]).toBeLessThanOrEqual(6);
  });

for (const way of ['direct', 'relay'] as const)
  test(`three seats lose a guest and play on, ${way}`, async ({
    browser,
    browserName,
  }) => {
    test.skip(way === 'direct' && browserName === 'webkit', NO_CANDIDATES);
    const players = await start(browser, 3, way);
    const [host, other, lost] = players as [Player, Player, Player];
    await move(players);
    await lost.page.context().close();
    await host.until({ status: 'paused' });
    await other.page.waitForFunction(() => table.now.match?.removal);
    // Too early: the first 30 s belong to the lost seat.
    expect(await host.goOn()).toBe(false);
    await lab!.advance(31_000);
    for (const player of [host, other]) await player.skip(31_000);
    expect(await host.goOn()).toBe(true);
    await other.page.waitForFunction(() => table.now.match?.removal?.asked);
    expect((await other.now()).matchStatus).toBe('paused');
    expect(await other.goOn()).toBe(true);
    for (const player of [host, other])
      await player.until({ status: 'playing' });
    same(await finish([host, other]));
  });

declare const table: typeof import('./page').table;
