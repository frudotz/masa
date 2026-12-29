import { expect, test, type Page } from '@playwright/test';
import { seedRandom } from './matches';
import { tavlaSpots } from './online';

const board = (page: Page) => page.getByTestId('tavla-board');
const roll = (page: Page) => page.getByTestId('tavla-roll');
const sources = (page: Page) => board(page).locator('[data-from]');

/** Throws until this device has a pair to play. The seed gives the first seat a free turn. */
async function untilDice(page: Page): Promise<[number, number]> {
  for (let i = 0; i < 40 && !(await sources(page).count()); i++) {
    if (await roll(page).isVisible())
      await roll(page)
        .click({ timeout: 1_000 })
        .catch(() => undefined);
    await page.waitForTimeout(250);
  }
  await expect(sources(page).first()).toBeVisible();
  const hint = await page.getByTestId('tavla-hint').innerText();
  const [, a, b] = /(\d)-(\d)/.exec(hint)!;
  return [Number(a), Number(b)];
}
/** A checker and a point that take the first die only, so that the turn goes on. */
async function firstStep(page: Page, die: number) {
  for (const from of await sources(page).evaluateAll((all) =>
    all.map((item) => Number(item.getAttribute('data-from'))),
  )) {
    await board(page).locator(`[data-from="${from}"]`).click();
    const target = board(page).locator(`[data-target="${from - die}"]`);
    const found = await target.count();
    await page.keyboard.press('Escape');
    await expect(board(page).locator('[data-target]')).toHaveCount(0);
    if (found)
      return {
        from: board(page).locator(`[data-from="${from}"]`),
        target,
      };
  }
  throw new Error('No checker can play the first die');
}

test.describe('Tavla', () => {
  test.setTimeout(60_000);
  test.beforeEach(async ({ page }) => {
    await seedRandom(page, 5);
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });

  test('with a mouse: press, take back, drag, drop beside, and reload', async ({
    page,
  }) => {
    await page.goto('./table/backgammon');
    const [die] = await untilDice(page);
    const before = await tavlaSpots(page);
    const undo = page.getByTestId('tavla-undo');
    const { from, target } = await firstStep(page, die);

    await from.click();
    await expect(from).toHaveAttribute('aria-pressed', 'true');
    await target.click();
    await expect(undo).toBeVisible();
    expect(await tavlaSpots(page)).not.toEqual(before);
    await undo.click();
    await expect(undo).toBeHidden();
    await expect.poll(() => tavlaSpots(page)).toEqual(before);

    const take = async () => {
      const box = (await from.boundingBox())!;
      const low = box.y > 300;
      await page.mouse.move(
        box.x + box.width / 2,
        low ? box.y + box.height - 20 : box.y + 20,
      );
      await page.mouse.down();
      await page.mouse.move(box.x + 60, 390, { steps: 4 });
      await expect(target).toBeVisible();
    };
    // Dropped on the bar the checker goes back.
    await take();
    await page.mouse.move(531, 390, { steps: 3 });
    await page.mouse.up();
    await expect(board(page).locator('[data-target]')).toHaveCount(0);
    expect(await tavlaSpots(page)).toEqual(before);

    await take();
    const goal = (await target.boundingBox())!;
    await page.mouse.move(goal.x + goal.width / 2, goal.y + goal.height / 2, {
      steps: 4,
    });
    await page.mouse.up();
    await expect(undo).toBeVisible();

    // A turn that has not been finished is not a move yet.
    await page.reload();
    await expect(sources(page).first()).toBeVisible();
    await expect.poll(() => tavlaSpots(page)).toEqual(before);
    await expect(undo).toBeHidden();
  });

  test('by keyboard alone through a whole turn', async ({
    page,
    browserName,
  }) => {
    const tab =
      browserName === 'webkit' && process.platform === 'darwin'
        ? 'Alt+Tab'
        : 'Tab';
    await page.goto('./table/backgammon');
    await expect(roll(page)).toBeVisible();
    const focused = (selector: string) =>
      page.evaluate(
        (wanted) => !!document.activeElement?.closest(wanted),
        selector,
      );
    for (let i = 0; i < 12 && !(await focused('.roll')); i++)
      await page.keyboard.press(tab);
    // From here on the table hands over whatever can be pressed next.
    let moved = 0;
    for (let i = 0; i < 80 && moved < 2; i++) {
      if (await focused('.roll, [data-from], [data-target]')) {
        if (await focused('[data-target]')) moved++;
        await page.keyboard.press(i % 2 ? 'Enter' : 'Space');
      }
      await page.waitForTimeout(200);
    }
    expect(moved).toBe(2);
    await expect(page.locator('.log li').first()).not.toBeEmpty();
  });

  test('says why a roll cannot be played before the turn passes', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.clock.install();
    // With these dice a checker usually cannot come in after a few turns.
    await seedRandom(page, 7);
    await page.goto('./table/backgammon');
    await expect(roll(page)).toBeVisible();
    // Only this test moves the time, or a slow computer could miss the words.
    const pause = async () =>
      page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1_000);
    await pause();
    const hint = page.getByTestId('tavla-hint');
    const offers = page.locator(
      '[data-testid="tavla-roll"], [data-target], [data-testid="tavla-board"]:not(:has([data-target])) [data-from]',
    );
    const again = page.getByTestId('result-again');
    for (let i = 0; i < 3_000; i++) {
      // A match may end without such a roll.
      if (await again.isVisible()) {
        await page.clock.resume();
        await again.click();
        await expect(roll(page)).toBeVisible();
        await pause();
      }
      if (
        /Kırık pulun giremiyor|oynayacak pulun yok/.test(await hint.innerText())
      )
        break;
      const count = await offers.count();
      if (count)
        await offers
          .nth((i * 7 + 3) % count)
          .click({ timeout: 1_000 })
          .catch(() => undefined);
      await page.clock.runFor(200);
    }
    await expect(hint).toHaveText(/^\d-\d.*Sıra geçiyor\.$/);
    await expect(page.getByTestId('turn')).toHaveText('Sıra sende');
    await expect(roll(page)).toHaveCount(0);
    await page.clock.runFor(3_500);
    await expect(hint).not.toHaveText(/Sıra geçiyor/);
    await expect(page.locator('.log')).toContainText('Oyuncu oynayamadı');
  });

  test('two people on one device, the board stays as it lies', async ({
    page,
  }) => {
    await page.goto('./play/backgammon');
    await page.getByTestId('room-same-device').click();
    await expect(board(page)).toBeVisible();
    const start = await tavlaSpots(page);
    const turn = page.getByTestId('turn');
    const first = await turn.innerText();
    await roll(page).click();
    await expect(turn).not.toHaveText(first);
    await expect(roll(page)).toBeVisible();
    await roll(page).click();
    await untilDice(page);
    expect(await tavlaSpots(page)).toHaveLength(start.length);
    const whose = await turn.innerText();
    for (let i = 0; i < 40 && (await turn.innerText()) === whose; i++) {
      const target = board(page).locator('[data-target]');
      const next = (await target.count()) ? target : sources(page);
      await next
        .first()
        .click({ timeout: 1_000 })
        .catch(() => undefined);
      await page.waitForTimeout(100);
    }
    await expect(turn).not.toHaveText(whose);
  });
});
