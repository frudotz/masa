import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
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
  seedRandom,
} from './matches';

const demonstrations: Readonly<Record<string, string>> = {
  'rule-stack-yes': '[data-pending-draw]',
  'rule-colour-yes': '[data-testid="okey-colour-hand"]',
  'rule-rising-yes':
    '[data-opening-sets]:not([data-opening-sets="101"]) [data-testid="okey-101-opening-minimums"], [data-opening-pairs]:not([data-opening-pairs="5"]) [data-testid="okey-101-opening-minimums"]',
};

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
  { id: 'backgammon', bots: 1, play: playTavla },
  { id: 'checkers', bots: 1, play: playBoard },
  { id: 'chess', bots: 1, play: playBoard },
  { id: 'fleet', bots: 1, play: playFleet },
  { id: 'fleet', bots: 1, rules: ['rule-hit-again'], play: playFleet },
  { id: 'color-cards', bots: 1, play: playCards },
  { id: 'color-cards', bots: 5, play: playCards },
  { id: 'color-cards', bots: 1, rules: ['rule-stack-yes'], play: playCards },
  { id: 'okey', bots: 3, play: (page) => playOkey(page) },
  { id: 'okey-101', bots: 3, play: (page) => playOkey101(page) },
  {
    id: 'okey',
    bots: 3,
    rules: ['rule-colour-yes', 'rule-points-10'],
    play: (page) => playOkey(page),
  },
  {
    id: 'okey-101',
    bots: 3,
    rules: ['rule-rising-yes', 'rule-hands-3'],
    play: (page) => playOkey101(page),
  },
  { id: 'pisti', bots: 1, play: (page) => playPisti(page) },
  { id: 'pisti', bots: 3, play: (page) => playPisti(page) },
];

test.describe('Complete matches against bots through the interface', () => {
  test.setTimeout(90_000);

  for (const { id, bots, rules = [], play } of GAMES) {
    const selector = rules.map((rule) => demonstrations[rule]).find(Boolean);
    test(`${[id, ...rules].join(' ')} with ${bots} bot(s) runs to its end`, async ({
      page,
      browserName,
    }) => {
      test.skip(
        browserName !== 'chromium' && !(selector && browserName === 'webkit'),
        'Baseline matches run in Chromium and the three new rule cases also run in WebKit.',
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

      let demonstrated = false;
      const observe = async () => {
        if (!selector || demonstrated) return;
        const rule = page.locator(selector);
        if (!(await rule.isVisible())) return;
        demonstrated = true;
        const directory = process.env['OPTION_SHOTS'];
        const viewport = page.viewportSize()!;
        for (const width of [390, 1280, 320]) {
          const height = width === 1280 ? 800 : 844;
          await page.setViewportSize({ width, height });
          await expect(rule).toBeInViewport({ ratio: 1 });
          if (directory && browserName === 'chromium' && width !== 320) {
            await mkdir(directory, { recursive: true });
            await page.screenshot({
              path: join(directory, `c-${id}-${width}.png`),
            });
          }
        }
        await page.setViewportSize(viewport);
      };
      const presses = !selector
        ? await play(page)
        : id === 'color-cards'
          ? await playCards(page, observe)
          : id === 'okey'
            ? await playOkey(page, Infinity, observe)
            : await playOkey101(page, Infinity, async () => {
                await observe();
                return false;
              });
      if (selector) expect(demonstrated).toBe(true);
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
