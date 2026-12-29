import { expect, test, type Page } from '@playwright/test';

/** Keeps every wording the turn line has had, however briefly. */
async function sit(page: Page, game: string): Promise<() => Promise<string[]>> {
  await page.clock.install();
  await page.goto('./');
  await page.getByTestId(`home-game-${game}`).click();
  await page.getByTestId('room-start').click();
  await expect(page.getByTestId('turn')).not.toBeEmpty();
  await page.evaluate(() => {
    const said = ((window as unknown as { said: string[] }).said =
      [] as string[]);
    new MutationObserver(() => {
      const turn = document.querySelector('[data-testid="turn"]');
      if (turn) said.push(turn.textContent!.trim());
    }).observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  });
  return () =>
    page.evaluate(() => (window as unknown as { said: string[] }).said);
}

/* The player is called "Oyuncu" until they choose a name. */
for (const [game, from, to] of [
  ['chess', 12, 28],
  ['checkers', 16, 24],
] as const)
  test(`${game} never names you in the third person while your move is shown`, async ({
    page,
  }) => {
    const said = await sit(page, game);
    const board = page.getByTestId(`${game}-board`);
    await board.locator(`.piece[data-square="${from}"]`).click();
    await board.locator(`[data-target="${to}"]`).click();
    // Until the bot has answered and the turn is back.
    await expect
      .poll(async () => {
        await page.clock.runFor(200);
        return board.locator('.piece[role="button"]').count();
      })
      .toBeGreaterThan(0);
    expect((await said()).filter((text) => text.includes('Oyuncu'))).toEqual(
      [],
    );
  });

test('the race never names you in the third person while your die rolls', async ({
  page,
}) => {
  const said = await sit(page, 'race-board');
  const die = page.getByTestId('race-die');
  await die.click();
  await expect
    .poll(async () => {
      await page.clock.runFor(200);
      return (await said()).length;
    })
    .toBeGreaterThan(0);
  await page.clock.runFor(1000);
  expect((await said()).filter((text) => text.includes('Oyuncu'))).toEqual([]);
});
