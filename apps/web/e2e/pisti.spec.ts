import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  pistiAdvice,
  pistiAsks,
  playPisti,
  seedRandom,
  patience,
} from './matches';

const cards = (page: Page) => page.getByTestId('pisti-card');
const line = (page: Page) => page.getByTestId('pisti-line');
const pile = (page: Page) => page.getByTestId('pisti-pile');
const handOf = (page: Page): Promise<string[]> =>
  cards(page).evaluateAll((all) =>
    all.map((card) => card.getAttribute('data-card')!),
  );

/** Only the test moves the clock, so bots and pauses take the same course on every computer. */
async function until(page: Page, ask: 'play' | 'deal'): Promise<void> {
  for (const more = patience(100); more() && (await pistiAsks(page)) !== ask;)
    await page.clock.runFor(200);
  expect(await pistiAsks(page)).toBe(ask);
}
async function drag(page: Page, card: Locator, up: number): Promise<void> {
  const box = (await card.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 5, y - up / 2, { steps: 3 });
  await page.mouse.move(x + 5, y - up, { steps: 3 });
  await page.mouse.up();
}
async function fourChairs(page: Page): Promise<void> {
  await page.goto('./play/pisti');
  await page.getByTestId('room-table-size').click();
  await page.getByTestId('room-start').click();
}
async function expectNoViolations(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .setLegacyMode()
    .analyze();
  expect(violations, JSON.stringify(violations, null, 1)).toEqual([]);
}

test.describe('Pişti', () => {
  test.setTimeout(60_000);
  test.beforeEach(async ({ page }) => {
    await seedRandom(page, 5);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.clock.install();
  });

  test('a card is thrown by a tap or by dragging it to the middle', async ({
    page,
  }) => {
    await page.goto('./table/pisti');
    await until(page, 'play');
    await expect(cards(page)).toHaveCount(4);
    await expect(pile(page)).toHaveAccessibleName(/^Ortada 4 kart/);
    const hand = await handOf(page);

    // Let go too early it goes back.
    await drag(page, cards(page).first(), 12);
    await page.clock.runFor(1000);
    expect(await handOf(page)).toEqual(hand);

    const [first, second] = hand;
    await drag(page, cards(page).first(), 300);
    await expect(pile(page)).toHaveAttribute('data-top', first!);
    await expect(cards(page)).toHaveCount(3);
    await until(page, 'play');

    await page.reload();
    await until(page, 'play');
    expect(await handOf(page)).toEqual(hand.slice(1));
    await page.locator(`[data-card="${second}"]`).click();
    await expect(cards(page)).toHaveCount(2);
  });

  test('a hand by keyboard', async ({ page }) => {
    await page.goto('./table/pisti');
    await until(page, 'play');
    const [, second] = await handOf(page);
    await cards(page).first().focus();
    await page.keyboard.press('ArrowRight');
    const focused = page.locator(':focus');
    await expect(focused).toHaveAttribute('data-card', second!);
    await expect(focused).toHaveAccessibleName(/^(maça|kupa|karo|sinek) /);
    await page.keyboard.press('Enter');
    await expect(cards(page)).toHaveCount(3);
    await until(page, 'play');
    // The next card to throw has the focus.
    await expect(page.getByTestId('pisti-hand').locator(':focus')).toHaveCount(
      1,
    );
    await page.keyboard.press('Enter');
    await expect(cards(page)).toHaveCount(2);
  });

  test('four people in two sides: captures, a pişti laid crosswise, the counted hand', async ({
    page,
  }) => {
    await fourChairs(page);
    await until(page, 'play');
    for (const seat of [1, 2, 3])
      await expect(page.getByTestId(`pisti-rival-${seat}`)).toContainText(
        `Masa Bot ${seat}`,
      );
    await expect(page.getByTestId('pisti-sheet')).toHaveAccessibleName(
      /Biz 0, Onlar 0/,
    );
    await expectNoViolations(page);

    const own = page.getByTestId('pisti-heap-0');
    let called = false;
    for (
      const more = patience(400);
      more() && (await pistiAsks(page)) !== 'deal';
    ) {
      called ||= (await page.getByTestId('pisti-call').count()) > 0;
      if ((await pistiAsks(page)) === 'play')
        await page.locator(`[data-card="${await pistiAdvice(page)}"]`).click();
      else await page.clock.runFor(300);
      if (
        called &&
        (await page.locator('[data-heap="0"] [data-pisti]').count())
      )
        break;
    }
    expect(called).toBe(true);
    await expect(own).toHaveAccessibleName(/^Biz: \d+ kart, pişti: /);
    await expect(line(page)).not.toBeEmpty();

    await playPisti(page, 1);
    await expect(page.getByTestId('pisti-over-title')).toHaveText(
      '1. el bitti',
    );
    const rows = await page
      .getByTestId('pisti-scores')
      .locator('tbody tr')
      .evaluateAll((all) =>
        all.map((row) =>
          [...row.querySelectorAll('td')].map((cell) =>
            Number(cell.textContent),
          ),
        ),
      );
    expect(rows).toHaveLength(5);
    for (const side of [0, 1]) {
      const [pistis, points, most, sum, total] = rows.map((row) => row[side]!);
      expect(pistis! + points! + most!).toBe(sum);
      expect(total).toBe(sum);
    }
    expect(rows[0]![0]).toBeGreaterThanOrEqual(10);
    await expectNoViolations(page);
    await page.getByTestId('pisti-next').click();
    await expect(cards(page).first()).toBeVisible();
    await until(page, 'play');
  });

  test('whoever takes the first pile may look at the cards from under it', async ({
    page,
  }) => {
    await page.goto('./table/pisti');
    const own = page.getByTestId('pisti-heap-0');
    const centre = page.getByTestId('pisti-centre');
    for (let deal = 0; deal < 40; deal++) {
      await until(page, 'play');
      const rival = await page.getByTestId('pisti-heap-1').textContent();
      // The bot was first: another match.
      if (rival!.trim()) {
        await seedRandom(page, 50 + deal);
        await page.goto('./play/pisti');
        await page.getByTestId('room-start').click();
        continue;
      }
      await page.locator(`[data-card="${await pistiAdvice(page)}"]`).click();
      for (
        let i = 0;
        i < 50 && !(await centre.count()) && !(await pistiAsks(page));
        i++
      )
        await page.clock.runFor(100);
      if (await centre.count()) break;
    }
    await expect(centre).toHaveAccessibleName(/^Yerden çıkanlar: /);
    await until(page, 'play');
    await expect(centre).toHaveCount(0);
    // The figures drawn on the cards must not become part of the button.
    await expect(own).toHaveRole('button');
    expect(await own.textContent()).toBe('');
    await expectNoViolations(page);
    await own.click();
    await expect(centre).toBeVisible();
    await own.click();
    await expect(centre).toHaveCount(0);
  });

  test('two people on one device never see the cards of the other', async ({
    page,
  }) => {
    await page.goto('./play/pisti');
    await page.getByTestId('room-add-person').click();
    await page.getByTestId('room-start').click();
    const cover = page.getByTestId('handoff');
    const open = page.getByTestId('handoff-open');
    const hands: string[][] = [];
    for (let turn = 0; turn < 4; turn++) {
      for (const more = patience(60); more() && !(await cover.count());)
        await page.clock.runFor(200);
      await expect(open).toBeFocused();
      await expect(page.locator('[data-card]')).toHaveCount(0);
      if (turn === 2) {
        await page.reload();
        await expect(cover).toBeVisible();
        await expect(page.locator('[data-card]')).toHaveCount(0);
      }
      await open.click();
      await expect(cover).toHaveCount(0);
      await until(page, 'play');
      hands.push(await handOf(page));
      await cards(page).last().click();
    }
    const [one, two, again] = hands as [string[], string[], string[]];
    expect(one.filter((card) => two.includes(card))).toEqual([]);
    expect(again).toEqual(one.slice(0, -1));
  });
});

test('with motion, a thrown card flies and a pişti is called out', async ({
  page,
}) => {
  await seedRandom(page, 5);
  await page.clock.install();
  await fourChairs(page);
  const call = page.getByTestId('pisti-call');
  for (const more = patience(400); more() && !(await call.count());) {
    if ((await pistiAsks(page)) === 'play')
      await page.locator(`[data-card="${await pistiAdvice(page)}"]`).click();
    else await page.clock.runFor(200);
  }
  await expect(call).toHaveText('Pişti!');
  // The word stands next to the pile, not over its top card.
  const word = (await call.boundingBox())!;
  const top = (await pile(page).boundingBox())!;
  expect(word.x).toBeGreaterThan(top.x + top.width - 1);
  await until(page, 'play');
  await expect(call).toHaveCount(0);
});
