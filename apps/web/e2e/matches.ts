import type { Page } from '@playwright/test';

const RESULT = '[data-testid="screen-result"]';

/** Presses whatever the table offers until the score paper lies there. Returns the presses made. */
async function playOn(
  page: Page,
  offers: string,
  choose: (count: number, turn: number) => number,
): Promise<number> {
  const result = page.locator(RESULT);
  const offer = page.locator(offers);
  for (let turn = 0; turn < 2000; turn++) {
    // Bots and moves take the time people need to follow them; here the clock runs ahead.
    for (let i = 0; i < 100 && !(await result.or(offer.first()).count()); i++)
      await page.clock.runFor(500);
    if (await result.count()) return turn;
    const count = await offer.count();
    if (count === 0) throw new Error(`Nothing to press after ${turn} presses`);
    // The offer can go away between counting and pressing, for example when the match ends.
    await offer
      .nth(choose(count, turn))
      .click({ timeout: 2_000 })
      .catch(() => undefined);
  }
  throw new Error('The match did not end');
}

export const playRace = (page: Page): Promise<number> =>
  playOn(
    page,
    '.die[aria-disabled="false"], .pawn[role="button"]',
    (count) => count - 1,
  );

/** Picks pieces and squares in a fixed but varied order. */
export const playBoard = (page: Page): Promise<number> =>
  playOn(
    page,
    '[data-target], [data-testid$="-board"]:not(:has([data-target])) .piece[role="button"], [data-testid^="promote-"]',
    (count, turn) => (turn * 7 + 3) % count,
  );
