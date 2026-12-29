import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { seedRandom, patience } from './matches';

const PHONE = { width: 360, height: 640 };

/** Opens a table against `bots` bots with a clock that the test moves. */
async function sitDown(page: Page, id: string, bots: number): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.install();
  await page.goto('./');
  await page.getByTestId(`home-game-${id}`).click();
  for (let seats = 2; seats <= bots; seats++)
    await page.getByTestId('room-add-bot').click();
  await page.getByTestId('room-start').click();
  await expect(page.getByTestId('screen-table')).toBeVisible();
}

/** States that the scan of whole pages in a11y.spec.ts does not reach. */
async function expectAccessible(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .setLegacyMode()
    .analyze();
  expect(violations, JSON.stringify(violations, null, 1)).toEqual([]);
}

/** Lets the clock run until it is there. */
async function runTo(page: Page, selector: string): Promise<void> {
  const target = page.locator(selector).first();
  for (const more = patience(150); more() && !(await target.count());)
    await page.clock.runFor(300);
  await expect(target).toBeVisible();
}

test.describe('Amiral Battı', () => {
  test.beforeEach(({ page }) => seedRandom(page, 7));

  test('ships are moved, turned and shuffled, and must not touch', async ({
    page,
  }) => {
    await sitDown(page, 'fleet', 1);
    const ready = page.getByTestId('fleet-ready');
    const name = (ship: number) =>
      page.getByTestId(`ship-${ship}`).getAttribute('aria-label');
    await expect(ready).toBeEnabled();
    await expect(page.getByTestId('fleet-turn')).toBeDisabled();

    // Keyboard: the arrows carry the ship into the corner, Enter turns it.
    await page.getByTestId('ship-4').focus();
    for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowUp');
    for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowLeft');
    expect(await name(4)).toContain('A1');
    const before = await name(4);
    await page.keyboard.press('Enter');
    expect(await name(4)).not.toBe(before);

    // The next one on top of it: not allowed, and said in words.
    await page.getByTestId('ship-3').focus();
    for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowUp');
    for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowLeft');
    await expect(ready).toBeDisabled();
    await expect(page.getByTestId('fleet-help')).toContainText('değ');

    await page.getByTestId('fleet-shuffle').click();
    await expect(ready).toBeEnabled();

    // Pointer: pick a ship, then turn it with the button.
    await page.getByTestId('ship-0').click();
    await expect(page.getByTestId('ship-0')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const lying = await name(0);
    await page.getByTestId('fleet-turn').click();
    expect(await name(0)).not.toBe(lying);
  });

  test('a ship follows the pointer', async ({ page }) => {
    await sitDown(page, 'fleet', 1);
    const ship = page.getByTestId('ship-0');
    const from = (await ship.boundingBox())!;
    const sea = (await page.getByTestId('placing-sea').boundingBox())!;
    const cell = sea.width / 10;
    await page.mouse.move(from.x + cell / 2, from.y + cell / 2);
    await page.mouse.down();
    await page.mouse.move(sea.x + cell / 2, sea.y + sea.height / 2, {
      steps: 6,
    });
    await page.mouse.move(sea.x + cell / 2, sea.y + cell / 2, { steps: 6 });
    await page.mouse.up();
    expect(await ship.getAttribute('aria-label')).toContain('A1');
  });

  test('on a phone a square is aimed at before the shot', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await sitDown(page, 'fleet', 1);
    await page.getByTestId('fleet-ready').click();
    await runTo(page, '[data-testid="target-sea"] [data-cell]');
    const sea = page.getByTestId('target-sea');
    const cells = sea.locator('[data-cell]');
    await expect(cells).toHaveCount(100);

    await sea.locator('[data-cell="35"]').click();
    await expect(cells).toHaveCount(100);
    await sea.locator('[data-cell="44"]').click();
    const fire = page.getByTestId('fleet-fire');
    await expect(fire).toBeVisible();
    await expectAccessible(page);
    expect((await fire.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await fire.click();
    await expect(fire).toHaveCount(0);
    await runTo(page, '[data-testid="target-sea"] [data-cell]');
    await expect(cells).toHaveCount(99);
    await expect(sea.locator('[data-cell="44"]')).toHaveCount(0);
  });

  test('the title of the other sea never cuts a name and leaves room for the turn', async ({
    page,
  }) => {
    for (const size of [PHONE, { width: 1280, height: 800 }]) {
      await page.setViewportSize(size);
      await page.goto('./');
      await sitDown(page, 'fleet', 1);
      await page.getByTestId('fleet-ready').click();
      await runTo(page, '[data-testid="target-sea"] [data-cell]');
      const title = page.getByTestId('target-title');
      await expect(title).toHaveText(/denizi$/);
      await expect(title).not.toContainText('…');
      const left = (await title.boundingBox())!;
      const right = (await page.getByTestId('turn').boundingBox())!;
      expect(left.x + left.width).toBeLessThan(right.x);
    }
  });

  test('the ships of the other player are nowhere in the page', async ({
    page,
  }) => {
    await sitDown(page, 'fleet', 1);
    await page.getByTestId('fleet-ready').click();
    await runTo(page, '[data-testid="target-sea"] [data-cell]');
    await expect(page.locator('[data-ships]')).toHaveCount(2);
    await expect(
      page.getByTestId('own-sea').locator('[data-ships]'),
    ).toHaveAttribute('data-ships', '5');
    await expect(
      page.getByTestId('target-sea').locator('[data-ships]'),
    ).toHaveAttribute('data-ships', '0');
  });
});

test.describe('Renkli Kartlar', () => {
  test('a hand of 15 and more cards stays readable on a phone', async ({
    page,
  }) => {
    await seedRandom(page, 1);
    await page.setViewportSize(PHONE);
    await sitDown(page, 'color-cards', 2);
    const cards = page.locator('[data-testid="cards-hand"] li');
    const deck = '[data-testid="cards-deck"][aria-disabled="false"]';
    while ((await cards.count()) < 16) {
      await runTo(page, `${deck}, [data-testid="cards-pass"]`);
      const pass = page.getByTestId('cards-pass');
      if (await pass.count()) await pass.click();
      else await page.locator(deck).click();
    }
    // The clock lets the cards come to rest.
    await page.clock.runFor(1000);
    const covered = await cards.evaluateAll((items) =>
      items.flatMap((item) => {
        const box = item.getBoundingClientRect();
        // Number and shape in the corner.
        return [
          [0.12, 0.09],
          [0.28, 0.12],
          [0.17, 0.29],
        ].flatMap(([x, y]) => {
          const top = document.elementFromPoint(
            box.x + box.width * x!,
            box.y + box.height * y!,
          );
          return item.contains(top) ? [] : [item.textContent];
        });
      }),
    );
    expect(covered).toEqual([]);
    const boxes = await cards.evaluateAll((items) =>
      items.map((item) => item.getBoundingClientRect().toJSON()),
    );
    for (const { left, right, width } of boxes) {
      expect(left).toBeGreaterThanOrEqual(0);
      expect(right).toBeLessThanOrEqual(PHONE.width);
      expect(width).toBeGreaterThan(70);
    }
    const middle = (await page.getByTestId('cards-deck').boundingBox())!;
    const status = (await page.getByTestId('turn').boundingBox())!;
    const highest = Math.min(...boxes.map(({ top }) => top));
    expect(middle.y + middle.height).toBeLessThanOrEqual(status.y + 4);
    expect(status.y + status.height).toBeLessThanOrEqual(highest);
  });

  test('colour, "tek kart" and catching by keyboard and pointer', async ({
    page,
  }) => {
    // Bots play on real time as well, so the same seed can take another course: leave room.
    test.slow();
    await seedRandom(page, 39);
    await sitDown(page, 'color-cards', 1);
    const seen = { colour: false, said: false, caught: false };
    const end = page.getByTestId('screen-result');
    for (let i = 0; i < 1500 && Object.values(seen).includes(false); i++) {
      if (await end.count()) {
        await page.getByTestId('result-again').click();
        await expect(page.getByTestId('cards-hand')).toBeVisible();
      }
      const grab = page.getByTestId('cards-catch');
      if (await grab.count()) {
        expect((await grab.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        if (!seen.caught) await expectAccessible(page);
        await grab.click();
        await expect(grab).toHaveCount(0);
        await page.clock.runFor(200);
        await expect(page.getByTestId('cards-line')).toContainText('yakaladı');
        seen.caught = true;
        continue;
      }
      const cards = page.getByTestId('card-playable');
      const deck = page.locator(
        '[data-testid="cards-deck"][aria-disabled="false"]',
      );
      if (await cards.count()) {
        const card = cards.last();
        await card.focus();
        await page.keyboard.press('Enter');
        await expect(card).toHaveAttribute('aria-pressed', 'true');
        const say = page.getByTestId('cards-announce');
        if (await say.count()) {
          await expect(page.getByTestId('cards-line')).toContainText(
            'yakalanabilirsin',
          );
          await say.click();
          seen.said = true;
        } else await page.keyboard.press('Enter');
        const choice = page.getByTestId('cards-colours');
        if (await choice.count()) {
          await expect(page.getByTestId('cards-colour-red')).toBeFocused();
          if (!seen.colour) await expectAccessible(page);
          await page.keyboard.press('Escape');
          await expect(choice).toHaveCount(0);
          await expect(card).toBeFocused();
          await page.keyboard.press('Enter');
          await page.getByTestId('cards-colour-green').click();
          await expect(
            page.getByTestId('cards-top').getByRole('img'),
          ).toHaveAccessibleName(/renk yeşil/);
          seen.colour = true;
        }
      } else if (await deck.count()) await deck.click();
      else await page.clock.runFor(300);
    }
    expect(seen).toEqual({ colour: true, said: true, caught: true });
  });

  test('of the others only the number of cards is in the page', async ({
    page,
  }) => {
    await sitDown(page, 'color-cards', 3);
    await expect(page.locator('[data-card]')).toHaveCount(7);
    const rival = page.getByTestId('rival-2');
    await expect(rival).toContainText('7 kart');
    await expect(rival.getByRole('img')).toHaveCount(0);
  });
});
