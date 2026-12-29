import { expect, test } from '@playwright/test';

/* Seven moves from the start, Black's king on e1 can reach c1 past d3 or past d4. */
const OPENING = [
  [19, 27],
  [41, 33],
  [17, 25],
  [33, 3],
  [20, 19],
  [3, 4],
  [21, 29],
] as const;
const [e1, e3, e4, c1, b1, d3, d4] = [4, 20, 28, 2, 1, 19, 27];

test('the player chooses which pieces fall when two chains end together', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./');
  await page.getByTestId('home-game-checkers').click();
  await page.getByTestId('room-same-device').click();
  const board = page.getByTestId('checkers-board');
  const piece = (square: number) =>
    board.locator(`.piece[data-square="${square}"]`);
  const target = (square: number) => board.locator(`[data-target="${square}"]`);
  for (const [from, to] of OPENING) {
    await board.locator(`.piece[role="button"][data-square="${from}"]`).click();
    await target(to).click();
  }

  await board.locator(`.piece[role="button"][data-square="${e1}"]`).click();
  // The last squares do not tell the chains apart, so the first landing is asked.
  await expect(board.locator('[data-target]')).toHaveCount(2);
  await expect(target(e3)).toBeVisible();
  await target(e4).click();
  await expect(target(b1)).toBeVisible();
  await target(c1).click();

  await expect(piece(c1)).toBeVisible();
  await expect(piece(d4)).toHaveCount(0);
  await expect(piece(d3)).toHaveCount(1);
});
