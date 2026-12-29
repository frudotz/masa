import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  okey101Advice,
  okey101Asks,
  okey101Do,
  playOkey101,
  seedRandom,
  patience,
} from './matches';

const tiles = (page: Page) => page.getByTestId('okey-101-tile');
const rows = (page: Page) => page.locator('[data-row]');
const line = (page: Page) => page.getByTestId('okey-101-line');
const fits = (page: Page) => page.getByTestId('okey-101-fit');

/** Only the test moves the clock, so bots and pauses take the same course on every computer. */
async function until(page: Page, ask: 'draw' | 'discard'): Promise<void> {
  for (const more = patience(150); more() && (await okey101Asks(page)) !== ask;)
    await page.clock.runFor(200);
  expect(await okey101Asks(page)).toBe(ask);
}
/** Plays as a bot would until the table is as the test needs it. */
async function playUntil(
  page: Page,
  done: () => Promise<boolean>,
): Promise<void> {
  let found = false;
  await playOkey101(page, 3, async () => (found = await done()));
  expect(found, 'the match offers what this test needs').toBe(true);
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
const arrangement = (page: Page) =>
  page.getByTestId('okey-101-rack').evaluate((box) => {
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
async function expectNoViolations(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .setLegacyMode()
    .analyze();
  expect(violations, JSON.stringify(violations, null, 1)).toEqual([]);
}
/** A tile on the rack that fits a set on the cloth, already pressed. */
async function pickFitting(page: Page): Promise<Locator | null> {
  if ((await okey101Asks(page)) !== 'discard') return null;
  if ((await rows(page).count()) === 0) return null;
  for (const tile of await tiles(page).all()) {
    await tile.click();
    if (await fits(page).count())
      return page.locator(
        `[data-tile="${await tile.getAttribute('data-tile')}"]`,
      );
    await tile.click();
  }
  return null;
}

test.describe('101', () => {
  test.setTimeout(60_000);
  test.beforeEach(async ({ page }) => {
    await seedRandom(page, 7);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.clock.install();
  });

  test('tiles stand where they are put, sorting counts them, and too little is refused with a reason', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./table/okey-101');
    await until(page, 'discard');
    await expect(tiles(page)).toHaveCount(22);
    const size = (await tiles(page).first().boundingBox())!;
    expect(size.width).toBeGreaterThanOrEqual(43.5);
    const box = (await page.getByTestId('okey-101-rack').boundingBox())!;
    await drag(page, tiles(page).first(), [
      box.x + box.width - 40,
      box.y + box.height * 0.83,
    ]);
    const moved = await arrangement(page);
    await page.reload();
    await until(page, 'discard');
    expect(await arrangement(page)).toEqual(moved);

    await page.getByTestId('okey-101-sort-pairs').click();
    const pairs = await arrangement(page);
    await page.getByTestId('okey-101-sort-sets').click();
    const sets = await arrangement(page);
    expect(sets).not.toEqual(pairs);
    const ids = (all: readonly number[][]) => all.map(([id]) => id!).sort();
    expect(ids(sets)).toEqual(ids(moved));
    await expect(page.getByTestId('okey-101-count')).toContainText(
      /Açılacak: \d+/,
    );

    // The starter only throws. In the next turn the button says how much is missing.
    await expect(page.getByTestId('okey-101-open')).toHaveCount(0);
    await tiles(page).last().click();
    await page.locator('[data-own]').click();
    await until(page, 'draw');
    await page.getByTestId('okey-101-pile').click();
    await until(page, 'discard');
    await page.getByTestId('okey-101-open').click();
    await expect(line(page)).toContainText(/\d+ (sayı|çift) daha gerek/);
    await expect(tiles(page)).toHaveCount(22);
  });

  test('a tile from the left can go back until it is used', async ({
    page,
  }) => {
    await page.goto('./table/okey-101');
    await playUntil(
      page,
      async () =>
        (await okey101Asks(page)) === 'draw' &&
        (await okey101Advice(page)).type === 'take',
    );
    const before = await arrangement(page);
    const corner = page.locator('.offer');
    const seat = await corner.getAttribute('data-corner');
    const left = page.getByTestId(`okey-101-corner-${seat}`);
    const tile = await left
      .locator('[data-thrown]')
      .last()
      .getAttribute('data-thrown');
    const same = async () => {
      expect(await arrangement(page)).toEqual(before);
      await expect(left.locator(`[data-thrown="${tile}"]`)).toHaveCount(1);
      expect(await okey101Asks(page)).toBe('draw');
    };
    for (const back of [
      () => page.getByTestId('okey-101-return').click(),
      () => left.click(),
      async () => {
        await page.keyboard.press('Escape');
        await page.keyboard.press('Escape');
      },
    ]) {
      await left.click();
      expect(await okey101Asks(page)).toBe('use');
      await expect(tiles(page)).toHaveCount(before.length + 1);
      await expect(line(page)).toContainText('geri koy');
      // It cannot be thrown, and a reload would not find it on the rack.
      await expect(page.getByTestId('okey-101-corner-0')).toHaveAttribute(
        'aria-disabled',
        'true',
      );
      await back();
      await same();
    }
    await left.click();
    await page.reload();
    await until(page, 'draw');
    await same();

    const laid = await rows(page).count();
    const loose = await page
      .locator('[data-row]')
      .evaluateAll((all) =>
        all.map((row) => row.getAttribute('data-tiles')).join(),
      );
    await okey101Do(page, await okey101Advice(page));
    await until(page, 'discard');
    const now = await page
      .locator('[data-row]')
      .evaluateAll((all) =>
        all.map((row) => row.getAttribute('data-tiles')).join(),
      );
    expect(await rows(page).count()).toBeGreaterThanOrEqual(laid);
    expect(loose.split(',')).not.toContain(tile);
    expect(now.split(',')).toContain(tile);
  });

  test('a fitting tile is shown its place, costs a fine when thrown, and goes there by dragging', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./table/okey-101');
    let tile: Locator | null = null;
    await playUntil(page, async () => {
      tile = await pickFitting(page);
      return tile !== null;
    });
    const own = tile! as Locator;
    const id = (await own.getAttribute('data-tile'))!;
    await expect(line(page)).toContainText('İşaretli');
    await expectNoViolations(page);

    await page.locator('[data-own]').click();
    await expect(line(page)).toContainText('101 ceza');
    await page.getByTestId('okey-101-keep').click();
    await expect(own).toHaveCount(1);
    await expect(
      page.locator('[data-own] [data-thrown]').last(),
    ).not.toHaveAttribute('data-thrown', id);

    await own.click();
    const target = await middle(fits(page).first());
    await own.click();
    await expect(fits(page)).toHaveCount(0);
    await drag(page, own, target);
    await expect(own).toHaveCount(0);
    await until(page, 'discard');
    const laid = await rows(page).evaluateAll((all) =>
      all.map((row) => row.getAttribute('data-tiles')).join(),
    );
    expect(laid.split(',')).toContain(id);
  });

  test('who throws a fitting tile all the same finds the fine on the slip', async ({
    page,
  }) => {
    await page.goto('./table/okey-101');
    let tile: Locator | null = null;
    await playUntil(page, async () => {
      tile = await pickFitting(page);
      return tile !== null;
    });
    const id = (await (tile! as Locator).getAttribute('data-tile'))!;
    await page.locator('[data-own]').click();
    // Pressing Enter twice does not cost anything.
    await expect(page.getByTestId('okey-101-keep')).toBeFocused();
    await page.getByTestId('okey-101-anyway').press('Enter');
    await expect(page.locator(`[data-tile="${id}"]`)).toHaveCount(0);
    const slip = page.getByTestId('okey-101-slip');
    await expect(slip).toContainText('+101');
    await slip.click();
    const sheet = page.getByTestId('okey-101-sheet');
    await expect(sheet).toContainText('101');
    await expectNoViolations(page);
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
  });

  test('a turn by keyboard: carry a tile, throw, draw, and lay one off', async ({
    page,
    browserName,
  }) => {
    await page.goto('./table/okey-101');
    await until(page, 'discard');
    const focused = page.locator(':focus');
    const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
    const reach = async (target: Locator, by: string) => {
      const there = () =>
        target.evaluate((element) => element === document.activeElement);
      for (let i = 0; i < 12 && !(await there()); i++)
        await page.keyboard.press(by);
      await expect(target).toBeFocused();
    };
    await tiles(page).first().focus();
    const name = (await focused.getAttribute('aria-label'))!.split(',')[0]!;
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await expect(focused).toHaveAttribute('aria-label', new RegExp(name));
    // The corner to throw to comes right after the rack.
    await reach(page.locator('[data-own]'), tab);
    await page.keyboard.press('Enter');
    await until(page, 'draw');
    await expect(page.getByTestId('okey-101-pile')).toBeFocused();
    await page.keyboard.press('Enter');
    await until(page, 'discard');
    await expect(tiles(page)).toHaveCount(22);

    let tile: Locator | null = null;
    await playUntil(page, async () => {
      tile = await pickFitting(page);
      return tile !== null;
    });
    const own = tile! as Locator;
    await own.press('Enter');
    await expect(fits(page)).toHaveCount(0);
    await own.press('Enter');
    await reach(fits(page).first(), tab);
    await expect(fits(page).first()).toHaveAccessibleName(/İşle|koy/);
    await page.keyboard.press('Enter');
    await expect(own).toHaveCount(0);
  });

  test('a hand ends with a reason for everybody and a line on the sheet', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./table/okey-101');
    await playOkey101(page, 1);
    await expect(page.getByTestId('okey-101-over-title')).not.toBeEmpty();
    await expect(page.locator('[data-testid="okey-101-why"] li')).toHaveCount(
      4,
    );
    await expect(
      page.locator('[data-testid="okey-101-sheet"] tr[data-hand="1"]'),
    ).toBeVisible();
    await expect(page.locator('[data-tile]')).toHaveCount(0);
    await expectNoViolations(page);
    await page.getByTestId('okey-101-next').click();
    await expect(tiles(page).first()).toBeVisible();
    // The deal goes round, so the bot to the right begins.
    await until(page, 'draw');
    await page.getByTestId('okey-101-slip').click();
    await expect(
      page.locator('[data-testid="okey-101-sheet"] tr[data-hand="1"]'),
    ).toBeVisible();
  });

  test('two people on one device never see the tiles of the other', async ({
    page,
  }) => {
    await page.goto('./play/okey-101');
    await page.getByTestId('room-add-person').click();
    await page.getByTestId('room-start').click();
    const cover = page.getByTestId('handoff');
    const hands: string[][] = [];
    for (let turn = 0; turn < 3; turn++) {
      for (const more = patience(80); more() && !(await cover.count());)
        await page.clock.runFor(200);
      await expect(page.locator('[data-tile]')).toHaveCount(0);
      if (turn === 2) {
        await page.reload();
        await expect(cover).toBeVisible();
        await expect(page.locator('[data-tile]')).toHaveCount(0);
      }
      await page.getByTestId('handoff-open').click();
      await expect(cover).toHaveCount(0);
      hands.push(
        await tiles(page).evaluateAll((all) =>
          all.map((tile) => tile.getAttribute('data-tile')!),
        ),
      );
      if ((await okey101Asks(page)) === 'draw') {
        await page.getByTestId('okey-101-pile').click();
        await until(page, 'discard');
      }
      const last = await tiles(page).last().getAttribute('data-tile');
      await okey101Do(page, { type: 'discard', tile: Number(last) });
    }
    const [one, two, again] = hands as [string[], string[], string[]];
    expect(one.filter((tile) => two.includes(tile))).toEqual([]);
    expect(again.filter((tile) => one.includes(tile))).toHaveLength(21);
  });
});

for (const [width, height] of [
  [320, 700],
  [390, 844],
  [1280, 800],
] as const)
  test(`101 with partners says who plays with whom and adds their points at ${width}px`, async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const directory = process.env['PAIRS_SHOTS'];
    const shot = async (name: string) => {
      if (directory && width !== 320)
        await page.screenshot({
          path: `${directory}/d-pairs-${name}-${width}.png`,
          fullPage: name === 'choice',
        });
    };
    const fitsAcross = () =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      );
    await seedRandom(page, 7);
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.clock.install();
    await page.goto('./');
    await page.getByTestId('home-game-okey-101').click();
    await page.getByTestId('rule-form-pairs').check();
    await page.getByTestId('rule-hands-3').check();
    const partners = page.getByTestId('partners');
    await expect(partners).toContainText('Bot 2');
    expect(await fitsAcross()).toBe(true);
    await shot('choice');
    await expectNoViolations(page);
    await page.getByTestId('room-start').click();

    await until(page, 'discard');
    const mate = page.getByTestId('okey-101-partner');
    await expect(mate).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('okey-101-ours')).toBeInViewport({
      ratio: 1,
    });
    await expect(page.getByTestId('okey-101-theirs')).toBeInViewport({
      ratio: 1,
    });
    await shot('table');
    await expectNoViolations(page);

    // A hand that everybody opens with pairs is dealt again and adds nothing.
    const sides = page.locator('[data-testid="okey-101-sides"] li');
    await playOkey101(page, Infinity, async () => (await sides.count()) > 0);
    await expect(sides).toHaveCount(2);
    await expect(page.getByTestId('okey-101-side-0')).toBeVisible();
    await expect(page.locator('[data-tile]')).toHaveCount(0);
    expect(await fitsAcross()).toBe(true);
    await shot('hand');
    await expectNoViolations(page);
    await page.getByTestId('okey-101-next').click();

    await playOkey101(page);
    await expect(page.getByTestId('result-reason')).toContainText('Bot');
    await expect(page.getByTestId('okey-101-side-1')).toBeVisible();
    expect(await fitsAcross()).toBe(true);
    await shot('result');
    await expectNoViolations(page);
  });
