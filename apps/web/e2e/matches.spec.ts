import { mkdir } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  playBoard,
  playCards,
  playFleet,
  playOkey,
  playOkey101,
  playPisti,
  playRace,
  playTavla,
  playTavlaGame,
  seedRandom,
} from './matches';

const GAMES: readonly {
  readonly id: string;
  readonly bots: number;
  /** Answers to the questions about the rules, by test id. */
  readonly rules?: readonly string[];
  readonly play: (page: Page) => Promise<number>;
}[] = [
  { id: 'race-board', bots: 1, play: playRace },
  { id: 'race-board', bots: 3, play: playRace },
  {
    id: 'race-board',
    bots: 1,
    rules: ['rule-tries-1', 'rule-hit-again'],
    play: playRace,
  },
  { id: 'race-board', bots: 1, rules: ['rule-block-yes'], play: playRace },
  { id: 'backgammon', bots: 1, play: playTavla },
  {
    id: 'backgammon',
    bots: 1,
    rules: ['rule-target-3', 'rule-mars-3'],
    play: playTavla,
  },
  { id: 'backgammon', bots: 1, rules: ['rule-target-5'], play: playTavla },
  { id: 'checkers', bots: 1, play: playBoard },
  { id: 'chess', bots: 1, play: playBoard },
  { id: 'fleet', bots: 1, play: playFleet },
  { id: 'fleet', bots: 1, rules: ['rule-hit-again'], play: playFleet },
  { id: 'color-cards', bots: 1, play: playCards },
  { id: 'color-cards', bots: 5, play: playCards },
  { id: 'okey', bots: 3, play: (page) => playOkey(page) },
  { id: 'okey-101', bots: 3, play: (page) => playOkey101(page) },
  { id: 'pisti', bots: 1, play: (page) => playPisti(page) },
  { id: 'pisti', bots: 3, play: (page) => playPisti(page) },
];

test.describe('Complete matches against bots through the interface', () => {
  test.setTimeout(150_000);

  for (const { id, bots, rules = [], play } of GAMES) {
    test(`${[id, ...rules].join(' ')} with ${bots} bot(s) runs to its end`, async ({
      page,
      browserName,
    }) => {
      test.skip(
        browserName !== 'chromium' &&
          !(
            browserName === 'webkit' &&
            rules.some((rule) => /rule-(target-[35]|block-yes)/.test(rule))
          ),
        'The new board options also run on WebKit.',
      );
      const problems: string[] = [];
      page.on('pageerror', (error) => problems.push(error.message));

      // The same deals every time: the tally stays away after a shared win.
      await seedRandom(page, 7);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.clock.install();
      await page.goto('./');
      await page.getByTestId(`home-game-${id}`).click();
      for (const rule of rules) await page.getByTestId(rule).check();
      // In Okey and Pişti the bots are there from the start.
      if (id === 'pisti') {
        if (bots > 1) await page.getByTestId('room-table-size').click();
      } else
        for (let seats = 2; !id.startsWith('okey') && seats <= bots; seats++)
          await page.getByTestId('room-add-bot').click();
      await page.getByTestId('room-start').click();

      const presses = await play(page);
      if (
        rules.some(
          (rule) => rule === 'rule-target-3' || rule === 'rule-target-5',
        )
      )
        await expect(page.getByTestId('tavla-final-score')).toBeVisible();
      expect(presses).toBeGreaterThan(3);
      await expect(page.getByTestId('result-reason')).not.toBeEmpty();
      await expect(page.getByTestId('tally')).toBeVisible();
      const { violations } = await new AxeBuilder({ page })
        .setLegacyMode()
        .analyze();
      expect(violations, JSON.stringify(violations, null, 1)).toEqual([]);
      expect(problems).toEqual([]);

      await page.getByTestId('result-again').click();
      await expect(page.getByTestId('screen-table')).toBeVisible();
      await expect(
        page.getByTestId(id === 'fleet' ? 'fleet-ready' : 'turn'),
      ).toBeVisible();
    });
  }
});

const screenshot = async (page: Page, name: string) => {
  const directory = process.env.MASA_OPTIONS_SCREENSHOTS;
  if (!directory) return;
  await mkdir(directory, { recursive: true });
  await page.screenshot({ path: directory + '/b-' + name + '.png' });
};

for (const [width, height] of [
  [320, 844],
  [390, 844],
  [1280, 800],
] as const) {
  test(`a two-pawn block fits and both pawns can be pressed at ${width}px`, async ({
    page,
    browserName,
  }) => {
    test.skip(
      browserName === 'firefox',
      'The two board test engines cover this case.',
    );
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.clock.install();
    await page.goto('./');
    await page.getByTestId('home-game-race-board').click();
    await page.getByTestId('rule-block-yes').check();
    await page.getByTestId('room-start').click();
    const die = page.getByTestId('race-die');
    await expect(die).toHaveAttribute('aria-disabled', 'false');
    await page.evaluate(() => {
      const dice = [5, 5, 0];
      const random = crypto.getRandomValues.bind(crypto);
      crypto.getRandomValues = (values) => {
        if (
          values instanceof Uint32Array &&
          values.length === 1 &&
          dice.length
        ) {
          values[0] = dice.shift()!;
          return values;
        }
        return random(values);
      };
    });
    for (let i = 0; i < 2; i++) {
      await die.click();
      await page.clock.runFor(2500);
      await page.locator('[data-progress="0"][role="button"]').first().click();
      await page.clock.runFor(2500);
    }
    await die.click();
    await page.clock.runFor(2500);
    const stack = page.locator('[data-stacked][role="button"]');
    await expect(stack).toHaveCount(2);
    for (const pawn of await stack.all()) await pawn.click({ trial: true });
    if (browserName === 'chromium' && width > 320)
      await screenshot(page, `block-${width}`);
    await stack.last().click();
    await page.clock.runFor(2500);
    await expect(page.locator('[data-stacked]')).toHaveCount(0);
  });
}

for (const [width, height] of [
  [390, 844],
  [1280, 800],
] as const) {
  test(`Tavla shows the score and next game at ${width}px`, async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'Screenshot reference engine.');
    await page.setViewportSize({ width, height });
    await seedRandom(page, 7);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.clock.install();
    await page.goto('./');
    await page.getByTestId('home-game-backgammon').click();
    await page.getByTestId('rule-target-5').check();
    await page.getByTestId('rule-mars-3').check();
    await screenshot(page, `mars-${width}`);
    await page.getByTestId('room-start').click();
    await playTavlaGame(page);
    await expect(page.getByTestId('tavla-next')).toBeVisible();
    await expect(page.getByTestId('tavla-score')).toBeVisible();
    await screenshot(page, `target-${width}`);
  });
}
