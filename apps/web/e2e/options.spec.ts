import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  begin,
  CONNECT,
  enter,
  openRoom,
  player,
  startProduct,
  type Product,
} from './online';

/* The house rules of a room: chosen by its host, seen by its guests before they say ready. */
test.setTimeout(120_000);

let product: Product;
test.beforeAll(async () => {
  product = await startProduct();
});
test.afterAll(() => product?.stop());

async function accessible(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .setLegacyMode()
    .analyze();
  expect(violations, JSON.stringify(violations, null, 1)).toEqual([]);
}
async function resign(page: Page) {
  await page.getByTestId('table-menu').click();
  await page.getByTestId('menu-resign').click();
  await page.getByTestId('confirm-yes').click();
}

test('a guest sees the rules, agrees to them again after a change, and a rematch keeps them', async ({
  browser,
}) => {
  const host = await player(browser);
  const guest = await player(browser, 390);
  await host.page.goto(product.site + '/play/batak');
  await host.page.getByTestId('rule-form-spades').check();
  await host.page.getByTestId('rule-hands-5').check();
  await host.page.getByTestId('invite-name').fill('Ada');
  await host.page.getByTestId('room-invite').click();
  await expect(host.page.getByTestId('room-code')).toBeVisible();
  await expect(host.page.getByTestId('rule-form-spades')).toBeChecked();
  await expect(host.page.getByTestId('rule-hands-5')).toBeChecked();
  await host.page.getByTestId('room-copy-link').click();
  const copied = () =>
    host.page.evaluate(() => (globalThis as { copied?: string }).copied);
  await expect.poll(copied).toContain('/j#');

  await guest.page.goto((await copied())!);
  await enter(guest.page, 'Derya');
  const note = guest.page.getByTestId('rule-note');
  // Until the two are connected nobody claims to know the rules, or not to know them.
  await expect(guest.page.getByTestId('rules-unknown')).toHaveCount(0);
  await expect(note).toContainText('Koz maça, 5 el', CONNECT);
  await expect(guest.page.getByTestId('rule-choice')).toHaveCount(0);
  await accessible(guest.page);
  await guest.page.getByTestId('room-ready').click();
  const seats = host.page.getByTestId('room-seats');
  await expect(seats).not.toContainText('hazır değil');
  await expect(guest.page.getByTestId('rules-changed')).toHaveCount(0);

  await host.page.getByTestId('rule-form-pairs').check();
  await expect(note).toContainText('Eşli, 5 el');
  await expect(guest.page.getByTestId('rules-changed')).toBeVisible();
  await expect(seats).toContainText('hazır değil');
  await accessible(guest.page);
  await accessible(host.page);

  // Two people sit opposite each other, so they are partners against the bots.
  await begin(host.page, guest.page, 'batak-hand');
  for (const { page } of [host, guest]) {
    await expect(page.getByTestId('batak-form')).toHaveText('Eşli');
    await expect(page.locator('.round')).toContainText('/ 5');
    await expect(page.getByTestId('batak-sheet').locator('th')).toHaveText([
      'Biz',
      'Onlar',
    ]);
  }
  await expect(host.page.getByTestId('batak-rival-2')).toContainText('Derya');

  await guest.page.reload();
  await expect(guest.page.getByTestId('batak-form')).toHaveText(
    'Eşli',
    CONNECT,
  );
  await guest.page.getByTestId('table-menu').click();
  await guest.page.getByTestId('menu-rules').click();
  await expect(guest.page.getByTestId('rules-dialog')).toContainText(
    'İki eşin birlikte',
  );
  await guest.page.getByTestId('rules-close').click();

  // A bid that arrives shows that the two have found each other again. A resignation before that can
  // get lost, in every dealt game.
  await host.page.getByTestId('batak-pass').click();
  await expect(guest.page.locator('[data-ask="bid"]')).toBeVisible(CONNECT);
  await resign(guest.page);
  for (const { page } of [host, guest])
    await expect(page.getByTestId('screen-result')).toBeVisible(CONNECT);
  await host.page.getByTestId('result-again').click();
  await expect(guest.page.getByTestId('screen-result')).toContainText('Kurucu');
  await guest.page.getByTestId('result-again').click();
  await expect(note).toContainText('Eşli, 5 el');
  await begin(host.page, guest.page, 'batak-hand');
  for (const { page, problems } of [host, guest]) {
    await expect(page.getByTestId('batak-form')).toHaveText('Eşli');
    expect(problems).toEqual([]);
  }
  await guest.close();
  await host.close();
});

test('a game without a choice asks and says nothing', async ({ browser }) => {
  const host = await player(browser);
  const guest = await player(browser, 320);
  await guest.page.goto(await openRoom(host.page, product.site, 'checkers'));
  await enter(guest.page, 'Derya');
  await expect(guest.page.getByTestId('room-ready')).toBeVisible();
  await expect(guest.page.getByTestId('room-ready')).toBeEnabled(CONNECT);
  for (const { page } of [host, guest])
    for (const id of ['rule-choice', 'rule-note', 'rules-unknown'])
      await expect(page.getByTestId(id)).toHaveCount(0);
  await guest.close();
  await host.close();
});
