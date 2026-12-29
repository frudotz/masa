import { expect, test } from '@playwright/test';
import { launchOptions } from '../../../packages/network/browser/table';
import {
  begin,
  CONNECT,
  enter,
  openRoom,
  player,
  startProduct,
  type Player,
  type Product,
} from './online';

test.use({
  launchOptions: [
    ({ browserName }, use) => use(launchOptions(browserName)),
    { scope: 'worker' },
  ],
});
// One build and one local service for the whole file.
test.describe.configure({ mode: 'default' });
test.setTimeout(90_000);

let product: Product;
test.beforeAll(async () => {
  product = await startProduct();
});
test.afterAll(() => product?.stop());

/** Nothing went wrong unseen: no exception, no unhandled rejection. */
async function goHome(...players: readonly Player[]): Promise<void> {
  for (const { problems, close } of players) {
    expect(problems).toEqual([]);
    await close();
  }
}

test('nobody answers a knock: both see that it is over, and the visitor knocks again', async ({
  browser,
}) => {
  const host = await player(browser);
  const guest = await player(browser, 390);
  for (const { page } of [host, guest]) await page.clock.install();
  await openRoom(host.page, product.site);
  const code = (await host.page.getByTestId('room-code').innerText()).trim();
  await guest.page.goto(`${product.site}/room/${code.replace(' ', '')}`);
  await enter(guest.page, 'Derya');
  await expect(guest.page.getByTestId('door-waiting')).toBeVisible();
  await expect(host.page.getByTestId('room-knock')).toBeVisible();

  await product.lab.advance(61_000);
  for (const { page } of [host, guest]) await page.clock.fastForward(61_000);
  await expect(guest.page.getByTestId('door-unanswered')).toBeVisible();
  await expect(host.page.getByTestId('room-knock')).toHaveCount(0);

  await guest.page.getByTestId('door-knock-again').click();
  await guest.page.getByTestId('door-knock').click();
  await host.page.getByTestId('knock-let-in').click();
  await expect(host.page.getByTestId('room-seats')).toContainText('Derya');
  await goHome(host, guest);
});

test('double clicks do once what one click does', async ({ browser }) => {
  const host = await player(browser);
  const guest = await player(browser, 390);
  await host.page.goto(`${product.site}/play/checkers`);
  await host.page.getByTestId('invite-name').fill('Ada');
  await host.page.getByTestId('room-invite').dblclick();
  await expect(host.page.getByTestId('room-code')).toBeVisible();
  await host.page.getByTestId('room-copy-link').dblclick();
  const link = await host.page.evaluate(
    () => (globalThis as { copied?: string }).copied!,
  );
  const lock = host.page.getByTestId('room-lock');
  await lock.dblclick();
  await expect(lock).toHaveAttribute('aria-pressed', 'true');
  await lock.click();
  await expect(lock).toHaveAttribute('aria-pressed', 'false');

  await guest.page.goto(link);
  await guest.page.getByTestId('door-name-input').fill('Derya');
  await guest.page.getByTestId('door-knock').dblclick();
  await guest.page.getByTestId('room-ready').dblclick(CONNECT);
  await expect(guest.page.getByTestId('room-ready')).toHaveText(
    'Hazır değilim',
  );
  await host.page.getByTestId('room-start').dblclick(CONNECT);
  const pages = [host.page, guest.page];
  for (const page of pages)
    await expect(page.getByTestId('checkers-board')).toBeVisible(CONNECT);
  await guest.page.getByTestId('table-menu').click();
  await guest.page.getByTestId('menu-resign').click();
  await guest.page.getByTestId('confirm-yes').dblclick();
  for (const page of pages)
    await expect(page.getByTestId('screen-result')).toBeVisible(CONNECT);
  await host.page.getByTestId('result-again').dblclick();
  await expect(guest.page.getByTestId('screen-result')).toContainText(
    'Kurucu',
    CONNECT,
  );
  await guest.page.getByTestId('result-again').click();
  await begin(host.page, guest.page, 'checkers-board');
  await goHome(host, guest);
});

test('the same person in two tabs plays in one of them', async ({
  browser,
}) => {
  const host = await player(browser);
  const guest = await player(browser, 390);
  await guest.page.goto(await openRoom(host.page, product.site));
  await enter(guest.page, 'Derya');
  await begin(host.page, guest.page, 'checkers-board');
  const second = await guest.page.context().newPage();
  await second.goto(guest.page.url());
  await expect(second.getByTestId('checkers-board')).toBeVisible(CONNECT);
  await expect(guest.page.locator('[data-status="replaced"]')).toBeVisible();
  await guest.page.getByTestId('note-take-back').click();
  await expect(second.locator('[data-status="replaced"]')).toBeVisible(CONNECT);
  await expect(guest.page.locator('[data-status="replaced"]')).toHaveCount(0);
  await expect(guest.page.getByTestId('checkers-board')).toBeVisible();
  await goHome(host, guest);
});

test('a reload in the lobby keeps the table, and strange names keep their owners', async ({
  browser,
}) => {
  const host = await player(browser);
  const guest = await player(browser, 390);
  await guest.page.goto(await openRoom(host.page, product.site, 'batak'));
  await enter(guest.page, '\u200fدانا 👨‍👩‍👧‍👦👨‍👩‍👧‍👦');
  const seats = host.page.getByTestId('room-seats');
  await expect(seats).toHaveAccessibleName(/دانا/);
  await guest.page.getByTestId('room-ready').click(CONNECT);
  await host.page.reload();
  await expect(host.page.getByRole('heading', { name: 'Batak' })).toBeVisible();
  await host.page.getByTestId('room-start').click(CONNECT);
  for (const { page } of [host, guest])
    await expect(page.getByTestId('batak-hand')).toBeVisible(CONNECT);
  await goHome(host, guest);
});

test('a wrong code, a locked room and an old link leave a way on', async ({
  browser,
}) => {
  const host = await player(browser);
  const guest = await player(browser, 390);
  const link = await openRoom(host.page, product.site);
  await guest.page.goto(`${product.site}/room/ABCD2345`);
  await enter(guest.page, 'Derya');
  await expect(guest.page.getByTestId('room-error')).toContainText('Giremedin');
  await expect(guest.page.getByTestId('door-knock')).toBeEnabled();

  await host.page.getByTestId('room-lock').click();
  await expect(host.page.getByTestId('room-lock')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await guest.page.goto(link);
  await enter(guest.page, 'Derya');
  await expect(guest.page.getByTestId('room-error')).toContainText('Giremedin');
  // Open again: the same page gets in.
  await host.page.getByTestId('room-lock').click();
  await expect(host.page.getByTestId('room-lock')).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await guest.page.getByTestId('door-knock').click();
  await expect(guest.page.getByTestId('room-ready')).toBeEnabled(CONNECT);
  await goHome(host, guest);
});

test('a change that the room refuses as one too many is told', async ({
  browser,
}) => {
  const host = await player(browser);
  await openRoom(host.page, product.site);
  const lock = host.page.getByTestId('room-lock');
  const told = host.page.getByText('Çok sık denendi');
  const pressed = () => lock.getAttribute('aria-pressed');
  // The room takes twenty changes in ten minutes, and some are not the player's.
  for (let turn = 1; turn <= 21 && !(await told.count()); turn++) {
    const before = await pressed();
    await lock.click();
    await expect(async () =>
      expect((await told.count()) > 0 || (await pressed()) !== before).toBe(
        true,
      ),
    ).toPass();
    if (turn < 10) await expect(told).toHaveCount(0);
  }
  await expect(told).toBeVisible();
  await goHome(host);
});

test('a late visitor waits for the next match', async ({ browser }) => {
  const host = await player(browser);
  const guest = await player(browser, 390);
  const late = await player(browser);
  const link = await openRoom(host.page, product.site, 'color-cards');
  await guest.page.goto(link);
  await enter(guest.page, 'Derya');
  await begin(host.page, guest.page, 'cards-hand');
  await late.page.goto(link);
  await enter(late.page, 'Nazlı');
  await expect(late.page.getByTestId('room-seats')).toBeVisible(CONNECT);
  await expect(late.page.getByTestId('cards-hand')).toHaveCount(0);
  await expect(late.page.getByText('Kurucu yeni maç açınca')).toBeVisible();
  await expect(host.page.getByTestId('cards-hand')).toBeVisible();
  await goHome(late, guest, host);
});
