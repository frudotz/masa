import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  okeyAdvice,
  okeyAsks,
  okeyDo,
  playOkey,
  seedRandom,
  patience,
} from './matches';

const rack = (page: Page) => page.getByTestId('okey-rack');
const tiles = (page: Page) => page.getByTestId('okey-tile');
const line = (page: Page) => page.getByTestId('okey-line');
const thrown = (page: Page, seat: number) =>
  page.getByTestId(`okey-corner-${seat}`).locator('[data-thrown]');

/** Only the test moves the clock, so bots and pauses take the same course on every computer. */
async function until(page: Page, ask: 'draw' | 'discard'): Promise<void> {
  for (const more = patience(100); more() && (await okeyAsks(page)) !== ask;)
    await page.clock.runFor(200);
  expect(await okeyAsks(page)).toBe(ask);
}
async function middle(target: Locator): Promise<[number, number]> {
  const box = (await target.boundingBox())!;
  return [box.x + box.width / 2, box.y + box.height / 2];
}
async function drag(
  page: Page,
  from: Locator,
  to: readonly [number, number],
): Promise<void> {
  const [x, y] = await middle(from);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move((x + to[0]) / 2, (y + to[1]) / 2, { steps: 3 });
  await page.mouse.move(...to, { steps: 3 });
  await page.mouse.up();
}
/** Id, and left and upper edge on the rack in hundredths of a tile. */
const arrangement = (page: Page) =>
  rack(page).evaluate((box) => {
    const { x, y } = box.getBoundingClientRect();
    return [...box.querySelectorAll('[data-tile]')].map((tile) => {
      const at = tile.getBoundingClientRect();
      return [
        Number(tile.getAttribute('data-tile')),
        Math.round(((at.x - x) / at.width) * 20),
        Math.round(((at.y - y) / at.width) * 20),
      ];
    });
  });

test.describe('Okey', () => {
  test.setTimeout(60_000);
  test.beforeEach(async ({ page }) => {
    await seedRandom(page, 7);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.clock.install();
  });

  test('tiles stand where the player puts them, also after a reload and a new tile', async ({
    page,
  }) => {
    await page.goto('./table/okey');
    await until(page, 'discard');
    await expect(tiles(page)).toHaveCount(15);
    const box = (await rack(page).boundingBox())!;
    const first = tiles(page).first();
    const id = await first.getAttribute('data-tile');
    const own = page.locator(`[data-tile="${id}"]`);

    await drag(page, first, [box.x + box.width - 90, box.y + box.height * 0.8]);
    const moved = await arrangement(page);
    const [x] = await middle(own);
    expect(Math.abs(x - (box.x + box.width - 90))).toBeLessThan(12);
    // By tapping: a tile, then an empty place.
    const other = tiles(page).nth(2);
    const second = await other.getAttribute('data-tile');
    await other.click();
    await expect(other).toHaveAttribute('aria-pressed', 'true');
    await page.mouse.click(box.x + box.width - 90, box.y + box.height * 0.25);
    const both = await arrangement(page);
    expect(both).not.toEqual(moved);
    await expect(page.locator(`[data-tile="${second}"]`)).toHaveAttribute(
      'aria-pressed',
      'false',
    );

    await page.reload();
    await until(page, 'discard');
    expect(await arrangement(page)).toEqual(both);

    // Thrown by dragging it to the right corner; the others stay where they are.
    await drag(page, own, await middle(page.getByTestId('okey-corner-0')));
    await expect(thrown(page, 0)).toHaveAttribute('data-thrown', id!);
    await until(page, 'draw');
    const rest = both.filter(([tile]) => tile !== Number(id));
    expect(await arrangement(page)).toEqual(rest);

    // A tile from the pile lands where it is dropped.
    await drag(page, page.getByTestId('okey-pile'), [
      box.x + box.width - 90,
      box.y + box.height * 0.8,
    ]);
    await until(page, 'discard');
    const next = await arrangement(page);
    expect(next).toHaveLength(15);
    for (const tile of rest) expect(next).toContainEqual(tile);
    const drawn = next.find(
      ([tile]) => !rest.some(([known]) => known === tile),
    )!;
    const [at] = await middle(page.locator(`[data-tile="${drawn[0]}"]`));
    expect(Math.abs(at - (box.x + box.width - 90))).toBeLessThan(12);
  });

  test('the buttons sort, and a hand that is not ready is refused with a reason', async ({
    page,
  }) => {
    await page.goto('./table/okey');
    await until(page, 'discard');
    const before = await arrangement(page);
    await page.getByTestId('okey-sort-runs').click();
    const runs = await arrangement(page);
    expect(runs).not.toEqual(before);
    await page.getByTestId('okey-sort-pairs').click();
    const pairs = await arrangement(page);
    expect(pairs).not.toEqual(runs);
    const ids = (all: readonly number[][]) => all.map(([id]) => id!).sort();
    expect(ids(pairs)).toEqual(ids(before));

    await tiles(page).last().click();
    await page.getByTestId('okey-indicator').click();
    await expect(line(page)).toContainText('Bitmiyor');
    await expect(tiles(page)).toHaveCount(15);
    expect(await okeyAsks(page)).toBe('discard');
  });

  test('a turn by keyboard: carry a tile, throw one, draw one', async ({
    page,
    browserName,
  }) => {
    await page.goto('./table/okey');
    await until(page, 'discard');
    await tiles(page).first().focus();
    const focused = page.locator(':focus');
    const name = (await focused.getAttribute('aria-label'))!.split(',')[0]!;
    await page.keyboard.press('ArrowRight');
    await expect(focused).not.toHaveAttribute('aria-label', new RegExp(name));
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Enter');
    await expect(focused).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowDown');
    await expect(focused).toHaveAttribute(
      'aria-label',
      new RegExp(`${name}, alt sıra`),
    );
    await page.keyboard.press('Enter');
    await expect(focused).toHaveAttribute('aria-pressed', 'false');

    await page.keyboard.press('Enter');
    const corner = page.getByTestId('okey-corner-0');
    await expect(corner).toHaveAccessibleName(`Sağ köşeye at: ${name}`);
    // Safari reaches buttons with Option and Tab.
    const back = browserName === 'webkit' ? 'Alt+Shift+Tab' : 'Shift+Tab';
    for (
      let i = 0;
      i < 9 && !(await corner.evaluate((el) => el === document.activeElement));
      i++
    )
      await page.keyboard.press(back);
    await expect(corner).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(tiles(page)).toHaveCount(14);
    await until(page, 'draw');
    // The next thing to press has the focus.
    await expect(page.getByTestId('okey-pile')).toBeFocused();
    await page.keyboard.press('Enter');
    await until(page, 'discard');
    await expect(tiles(page)).toHaveCount(15);
    await expect(rack(page).locator(':focus')).toHaveCount(1);
  });

  test('a hand ends with the sets of the winner, the points and the next hand', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./table/okey');
    await playOkey(page, 1);
    await expect(page.getByTestId('okey-over-title')).not.toBeEmpty();
    await expect(page.getByTestId('okey-over-reason')).not.toBeEmpty();
    await expect(page.getByTestId('okey-scores')).toBeVisible();
    await expect(page.locator('[data-tile]')).toHaveCount(0);
    const { violations } = await new AxeBuilder({ page })
      .setLegacyMode()
      .analyze();
    expect(violations, JSON.stringify(violations, null, 1)).toEqual([]);
    await page.getByTestId('okey-next').click();
    await expect(tiles(page).first()).toBeVisible();
    // The deal goes round, so the bot to the right begins.
    await until(page, 'draw');
  });

  test('two people on one device never see the tiles of the other', async ({
    page,
  }) => {
    await page.goto('./play/okey');
    await page.getByTestId('room-add-person').click();
    await page.getByTestId('room-start').click();
    const cover = page.getByTestId('handoff');
    const open = page.getByTestId('handoff-open');
    const hands: string[][] = [];
    for (let turn = 0; turn < 4; turn++) {
      for (const more = patience(60); more() && !(await cover.count());)
        await page.clock.runFor(200);
      await expect(open).toBeFocused();
      await expect(page.locator('[data-tile]')).toHaveCount(0);
      if (turn === 2) {
        await page.reload();
        await expect(cover).toBeVisible();
        await expect(page.locator('[data-tile]')).toHaveCount(0);
      }
      await open.click();
      await expect(cover).toHaveCount(0);
      hands.push(
        await tiles(page).evaluateAll((all) =>
          all.map((tile) => tile.getAttribute('data-tile')!),
        ),
      );
      if ((await okeyAsks(page)) === 'draw') {
        await page.getByTestId('okey-pile').click();
        await until(page, 'discard');
      }
      const advice = await okeyAdvice(page);
      expect(advice.type).toBe('discard');
      await okeyDo(page, advice);
    }
    const [one, two, again] = hands as [string[], string[], string[]];
    expect(one.filter((tile) => two.includes(tile))).toEqual([]);
    // The first player finds the own rack again.
    expect(again.filter((tile) => one.includes(tile))).toHaveLength(14);
  });
});
