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
  { id: 'okey', bots: 3, play: (page) => playOkey(page) },
  { id: 'okey-101', bots: 3, play: (page) => playOkey101(page) },
  { id: 'pisti', bots: 1, play: (page) => playPisti(page) },
  { id: 'pisti', bots: 3, play: (page) => playPisti(page) },
];

test.describe('Complete matches against bots through the interface', () => {
  test.skip(
    ({ browserName }) => browserName !== 'chromium',
    'One engine is enough for whole matches; flows.spec.ts covers all three.',
  );
  test.setTimeout(90_000);

  for (const { id, bots, rules = [], play } of GAMES) {
    test(`${[id, ...rules].join(' ')} with ${bots} bot(s) runs to its end`, async ({
      page,
    }) => {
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
