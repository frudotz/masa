import { expect, test, type Page } from '@playwright/test';

interface Heard {
  contexts: number;
  open: number;
  strokes: number;
}

/** Counts what the page asks of Web Audio. */
const listen = (page: Page) =>
  page.addInitScript(() => {
    const heard = { contexts: 0, open: 0, strokes: 0 };
    Object.assign(window, { heard });
    const Real = window.AudioContext;
    window.AudioContext = class extends Real {
      constructor() {
        super();
        heard.contexts++;
        heard.open++;
        // Without a sound device, as on a build machine, Firefox never gets it to run.
        Object.defineProperty(this, 'state', { value: 'running' });
      }
      override close(): Promise<void> {
        heard.open--;
        return super.close();
      }
    };
    for (const kind of [OscillatorNode, AudioBufferSourceNode]) {
      const { start } = kind.prototype;
      kind.prototype.start = function (this: never, ...when: [number?]) {
        heard.strokes++;
        return start.apply(this, when);
      };
    }
  });
const heard = (page: Page): Promise<Heard> =>
  page.evaluate(() => ({ ...(window as unknown as { heard: Heard }).heard }));

async function openTable(page: Page): Promise<void> {
  await page.getByTestId('home-game-chess').click();
  await page.getByTestId('room-same-device').click();
  await expect(page.getByTestId('chess-board')).toBeVisible();
}
async function move(page: Page, from: number, to: number): Promise<void> {
  const board = page.getByTestId('chess-board');
  await board.locator(`.piece[role="button"][data-square="${from}"]`).click();
  await board.locator(`[data-target="${to}"]`).click();
  await expect(board.locator(`.piece[data-square="${to}"]`)).toBeVisible();
}

test.describe('Sound', () => {
  test.beforeEach(({ page }) => listen(page));

  test('is off at first: nothing is even created', async ({ page }) => {
    await page.goto('./');
    await openTable(page);
    await move(page, 12, 28);
    expect(await heard(page)).toEqual({ contexts: 0, open: 0, strokes: 0 });
  });

  test('waits for something pressed, follows the pieces and stops at once', async ({
    page,
  }) => {
    await page.goto('./settings', { waitUntil: 'networkidle' });
    await page.getByTestId('settings-sound').check();
    // The switch answers.
    await expect
      .poll(async () => (await heard(page)).strokes)
      .toBeGreaterThan(0);
    await expect(page.locator('html')).toHaveAttribute(
      'data-preferences-saved',
      'true',
    );

    // A stored choice makes no sound by itself.
    await page.goto('./', { waitUntil: 'networkidle' });
    expect(await heard(page)).toEqual({ contexts: 0, open: 0, strokes: 0 });
    await openTable(page);
    const before = await heard(page);
    expect(before).toEqual({ contexts: 1, open: 1, strokes: 0 });
    await move(page, 12, 28);
    await expect
      .poll(async () => (await heard(page)).strokes)
      .toBeGreaterThan(0);

    await page.getByTestId('table-menu').click();
    await page.getByTestId('menu-sound').uncheck();
    await page.keyboard.press('Escape');
    const { strokes, open } = await heard(page);
    expect(open).toBe(0);
    await move(page, 52, 36);
    expect(await heard(page)).toEqual({ contexts: 1, open: 0, strokes });
  });
});
