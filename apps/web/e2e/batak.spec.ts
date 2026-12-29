import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { BATAK_OFFERS, playBatak, seedRandom, patience } from './matches';

const cards = (page: Page) => page.getByTestId('batak-card');
const ask = (page: Page) =>
  page
    .locator('[data-ask]')
    .evaluateAll((all) => all[0]?.getAttribute('data-ask'));
async function until(page: Page, target?: string) {
  for (const more = patience(80); more();) {
    const next = await ask(page);
    if (next && (!target || next === target)) return next;
    await page.clock.runFor(300);
  }
  throw new Error('No move');
}
/** The table hears of a new size with the next frame, which the clock of the test does not move. */
async function resize(page: Page, width: number, height: number) {
  const heard = page.evaluate(
    (to) =>
      new Promise<void>((resolve) => {
        const look = () => innerWidth === to.width && innerHeight === to.height;
        if (look()) return resolve();
        const listen = () => {
          if (!look()) return;
          removeEventListener('resize', listen);
          resolve();
        };
        addEventListener('resize', listen);
      }),
    { width, height },
  );
  await page.setViewportSize({ width, height });
  await heard;
  await page.clock.runFor(100);
}
async function accessible(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .setLegacyMode()
    .analyze();
  expect(violations, JSON.stringify(violations, null, 1)).toEqual([]);
}
test.describe('Batak', () => {
  test.setTimeout(90000);
  test.beforeEach(async ({ page }) => {
    await seedRandom(page, 5);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.clock.install();
  });
  test('each of 13 cards exposes a full touch target', async ({ page }) => {
    await page.goto('./table/batak');
    await expect(cards(page)).toHaveCount(13);
    for (const [width, height] of [
      [320, 568],
      [568, 320],
      [320, 640],
      [390, 844],
      [740, 360],
      [844, 390],
      [1280, 800],
    ] as const) {
      await resize(page, width, height);
      const reachable = () =>
        cards(page).evaluateAll((all) =>
          all.map((el) => {
            const { x, y, width } = el.getBoundingClientRect();
            return (
              [0, 43].every((dx) =>
                [1, 44].every((dy) =>
                  el.contains(
                    document.elementFromPoint(Math.ceil(x) + dx, y + dy),
                  ),
                ),
              ) && width >= 44
            );
          }),
        );
      // The fan takes its new size a moment after the window does.
      await expect.poll(reachable, String(width)).toEqual(Array(13).fill(true));
      expect(
        await page.evaluate(() => document.documentElement.scrollHeight),
      ).toBe(height);
    }
    await accessible(page);
  });
  test('bidding and following by keyboard, illegal cards explain why, the winner takes four', async ({
    page,
  }) => {
    await page.goto('./table/batak');
    await until(page, 'bid');
    const raise = page.getByRole('button', { name: 'Artır' });
    for (let n = 0; n < 8; n++) await raise.press('Enter');
    await page.getByTestId('batak-bid').press('Enter');
    await until(page, 'trump');
    await page.getByTestId('batak-trump').first().press('Enter');
    await until(page, 'play');
    const first = cards(page).first();
    await first.focus();
    await page.keyboard.press('ArrowRight');
    await expect(cards(page).nth(1)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('turn')).toContainText('Koz çıkmadan');
    await expect(cards(page)).toHaveCount(13);
    await page.locator(BATAK_OFFERS).first().press('Enter');
    await expect(cards(page)).toHaveCount(12);
    const four = page.locator('[data-played]');
    for (const more = patience(80); more() && (await four.count()) !== 4;)
      await page.clock.runFor(150);
    await expect(four).toHaveCount(4);
    await page.clock.runFor(550);
    await expect(four).toHaveCount(4);
    await until(page, 'play');
    await expect(page.locator('[data-card]:focus')).toHaveCount(1);
    await accessible(page);
    for (let i = 0; i < 13 && (await until(page)) !== 'deal'; i++)
      await page.locator(BATAK_OFFERS).first().click();
    await until(page, 'deal');
    const scores = page.getByTestId('batak-sheet');
    await expect(scores.locator('thead th')).toHaveCount(4);
    const rows = await scores
      .locator('tbody tr')
      .evaluateAll((all) =>
        all.map((row) =>
          Array.from(row.querySelectorAll('td'), (c) => Number(c.textContent)),
        ),
      );
    expect(rows[1]!.reduce((a, b) => a + b)).toBe(13);
    expect(rows[2]).toEqual(rows[3]);
    expect(rows[2]![0]).toBe(-13);
    await accessible(page);
    await page.getByTestId('batak-next').click();
    await expect(cards(page)).toHaveCount(13);
  });
  test('spoken bids, trump and the packet travel to the right seats with motion', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('./');
    await page.getByTestId('home-language').click();
    await page.getByTestId('home-game-batak').click();
    await page.getByTestId('room-start').click();
    await until(page, 'bid');
    await expect(page.getByTestId('batak-bid')).toHaveText('Bid 5');
    await page.getByTestId('batak-pass').click();
    await expect(page.getByTestId('batak-rival-0')).toContainText('Pass');
    // From here only the test moves the time, or a slow computer misses the moment of the sweep.
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1_000);
    let taker: string | null = null;
    for (const more = patience(130); more() && !taker;) {
      const move = page.locator(BATAK_OFFERS).first();
      if (await move.count()) await move.click();
      await page.clock.runFor(150);
      taker = await page
        .locator('[data-winner]')
        .evaluateAll((all) => all[0]?.getAttribute('data-winner') ?? null);
    }
    expect(taker).not.toBeNull();
    await expect(page.getByTestId('batak-contract')).toContainText('trumps');
    await expect(page.locator('[data-played]')).toHaveCount(4);
    await page.clock.runFor(1350);
    await expect(page.locator('[data-winner]')).toHaveClass(/swept/);
    await page.clock.runFor(320);
    await expect(
      page.getByTestId('batak-rival-' + taker).locator('.pile'),
    ).toHaveCount(1);
  });
  test('the cover clears both hands and survives a reload', async ({
    page,
  }) => {
    await page.goto('./play/batak');
    await page.getByTestId('room-add-person').click();
    await page.getByTestId('room-start').click();
    const cover = page.getByTestId('handoff');
    const hand = () =>
      cards(page).evaluateAll((all) =>
        all.map((el) => el.getAttribute('data-card')),
      );
    await expect(cover).toBeVisible();
    await page.getByTestId('handoff-open').click();
    const first = await hand();
    expect(first).toHaveLength(13);
    await page.getByTestId('batak-pass').click();
    for (const more = patience(50); more() && !(await cover.count());)
      await page.clock.runFor(300);
    await expect(cover).toBeVisible();
    await expect(cards(page)).toHaveCount(0);
    await page.reload();
    await expect(cover).toBeVisible();
    await expect(cards(page)).toHaveCount(0);
    await page.getByTestId('handoff-open').click();
    const second = await hand();
    expect(second).toHaveLength(13);
    expect(second.filter((c) => first.includes(c))).toEqual([]);
  });
  test('eleven hands, score sheet and rematch', async ({ page }) => {
    // Some 150 presses: 84 s in WebKit on the CI computer.
    test.setTimeout(180_000);
    await page.goto('./');
    await page.getByTestId('home-game-batak').click();
    await page.getByTestId('room-start').click();
    expect(await playBatak(page)).toBeGreaterThanOrEqual(143);
    await expect(page.getByTestId('result-reason')).toContainText('11 el');
    await expect(
      page.getByTestId('batak-sheet').locator('thead th'),
    ).toHaveCount(4);
    await accessible(page);
    await page.getByTestId('result-again').click();
    await expect(cards(page)).toHaveCount(13);
  });
  test('the rules are chosen by keyboard, in both languages and at every width', async ({
    page,
  }) => {
    await page.goto('./play/batak');
    const choice = page.getByTestId('rule-choice');
    await expect(choice.getByRole('radio', { checked: true })).toHaveCount(2);
    await expect(page.getByTestId('rule-form-auction')).toBeChecked();
    await expect(page.getByTestId('rule-hands-11')).toBeChecked();
    for (const [width, height] of [
      [320, 568],
      [568, 320],
      [390, 844],
      [844, 390],
      [1280, 800],
    ] as const) {
      await page.setViewportSize({ width, height });
      const lines = await choice.locator('label').evaluateAll((all) =>
        all.map((label) => {
          const { x, y, right, height, width } = label.getBoundingClientRect();
          return { x, y, right, small: height < 44 || width < 44 };
        }),
      );
      expect(lines.some(({ small }) => small)).toBe(false);
      expect(Math.max(...lines.map(({ right }) => right))).toBeLessThanOrEqual(
        width,
      );
      expect(new Set(lines.map(({ y }) => Math.round(y))).size).toBe(2);
    }
    await page.getByTestId('rule-form-auction').focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('radio', { name: 'Eşli' })).toBeChecked();
    await expect(page.getByTestId('rule-hint')).toContainText('eş olur');
    await accessible(page);
    // The rules in the dialog are those of the chosen form.
    await page.getByTestId('rules-open').click();
    await expect(page.getByTestId('rules-dialog')).toContainText(
      'İki eşin birlikte',
    );
    await page.keyboard.press('Escape');
    await page.goto('./rules/batak');
    await page.getByTestId('rule-form-spades').check();
    await expect(page.getByTestId('rules-text')).toContainText('koz hep maça');
    await page.goto('./');
    await page.getByTestId('home-language').click();
    await page.getByTestId('home-game-batak').click();
    await expect(page.getByRole('radio', { name: 'Pairs' })).toBeVisible();
    await accessible(page);
  });
  test('Koz Maça: everybody promises once, and five deals end the match', async ({
    page,
  }) => {
    await page.goto('./play/batak');
    await page.getByTestId('rule-form-spades').check();
    await page.getByTestId('rule-hands-5').check();
    await page.getByTestId('room-start').click();
    await until(page, 'bid');
    await expect(page.getByTestId('batak-pass')).toHaveCount(0);
    await expect(page.getByTestId('batak-form')).toHaveText('Koz maça');
    await page.getByRole('button', { name: 'Artır' }).press('Enter');
    await expect(page.getByTestId('batak-bid')).toHaveText('2 diyorum');
    await page.getByTestId('batak-bid').press('Enter');
    await until(page, 'play');
    await expect(page.getByTestId('batak-contract')).toContainText('Koz maça');
    await expect(page.getByTestId('batak-rival-0')).toContainText('/ 2');
    await accessible(page);
    // A saved match remembers its rules.
    await page.reload();
    await expect(page.getByTestId('batak-form')).toHaveText('Koz maça');
    expect(await playBatak(page)).toBeGreaterThan(60);
    await expect(page.getByTestId('result-reason')).toContainText('5 el');
    await accessible(page);
    await page.getByTestId('result-again').click();
    await until(page, 'bid');
    await expect(page.getByTestId('batak-form')).toHaveText('Koz maça');
    await expect(page.locator('.round')).toContainText('/ 5');
  });
  test('pairs: the taker plays the open hand of the partner, also by keyboard', async ({
    page,
  }) => {
    await page.goto('./play/batak');
    await page.getByTestId('rule-form-pairs').check();
    await page.getByTestId('rule-hands-5').check();
    await page.getByTestId('room-start').click();
    await until(page, 'bid');
    await expect(page.getByTestId('batak-bid')).toHaveText('8 diyorum');
    const raise = page.getByRole('button', { name: 'Artır' });
    for (let n = 0; n < 5; n++) await raise.press('Enter');
    await page.getByTestId('batak-bid').press('Enter');
    await until(page, 'trump');
    await expect(page.getByTestId('batak-open')).toHaveCount(0);
    await page.getByTestId('batak-trump').first().press('Enter');
    await until(page, 'play');
    const open = page.getByTestId('batak-open');
    const ids = (name: string) =>
      page
        .locator(`[${name}]`)
        .evaluateAll(
          (all, name) => all.map((el) => Number(el.getAttribute(name))).sort(),
          name,
        );
    const partner = await ids('data-open');
    const own = await ids('data-card');
    expect(partner).toHaveLength(13);
    expect(partner.filter((card) => own.includes(card))).toEqual([]);
    await expect(open).toHaveAttribute('aria-label', /açık eli: .*maça/i);
    await page.locator(BATAK_OFFERS).first().press('Enter');
    await until(page, 'play');
    // Now the cards of the partner lie below, and the own ones wait above.
    await expect(page.getByTestId('turn')).toHaveText('Eşinin elinden oyna.');
    expect(await ids('data-card')).toEqual(partner);
    expect(await ids('data-open')).toHaveLength(12);
    for (const [width, height] of [
      [320, 568],
      [568, 320],
      [390, 844],
      [740, 360],
      [844, 390],
      [1280, 800],
    ] as const) {
      await resize(page, width, height);
      const [laid, sheet, round, hand] = await Promise.all(
        [
          '[data-testid="batak-open"]',
          '[data-testid="batak-sheet"]',
          '.round',
          '[data-testid="batak-hand"]',
        ].map((item) =>
          page.locator(item).evaluate((el) => {
            const { left, right, top, bottom } = el.getBoundingClientRect();
            return { left, right, top, bottom };
          }),
        ),
      );
      const where = `${width}x${height}`;
      expect(laid!.top, where).toBeGreaterThanOrEqual(0);
      expect(laid!.left, where).toBeGreaterThanOrEqual(round!.right);
      expect(laid!.right, where).toBeLessThanOrEqual(sheet!.left + 3);
      expect(laid!.bottom, where).toBeLessThan(hand!.top);
      // The rival on the left begins below the line about the round, or beside it.
      const left = (await page.getByTestId('batak-rival-3').boundingBox())!;
      if (left.x < round!.right)
        expect(left.y, where).toBeGreaterThanOrEqual(round!.bottom - 1);
    }
    await accessible(page);
    expect(await playBatak(page)).toBeGreaterThan(60);
    const heads = page.getByTestId('batak-sheet').locator('thead th');
    await expect(heads).toHaveText(['Biz', 'Onlar']);
    await expect(page.getByTestId('result-reason')).toContainText('5 el');
    await accessible(page);
  });
});
