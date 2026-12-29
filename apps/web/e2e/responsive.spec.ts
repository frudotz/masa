import { expect, test } from '@playwright/test';
import { SCREENS } from './screens';

const VIEWPORTS = [
  { width: 320, height: 640 },
  { width: 360, height: 640 },
  { width: 390, height: 844 },
  { width: 740, height: 360 },
  { width: 820, height: 1180 },
  { width: 1280, height: 800 },
  { width: 1920, height: 1080 },
] as const;

/** A match fits the screen without scrolling: the board and what has to be pressed. */
const ON_SCREEN: Readonly<Record<string, readonly string[]>> = {
  'race-board': ['race-board', 'race-die', 'turn'],
  backgammon: ['tavla-board', 'turn', 'tavla-roll', 'tavla-pips-1'],
  checkers: ['checkers-board', 'turn'],
  chess: ['chess-board', 'turn'],
  fleet: ['fleet-turn', 'fleet-shuffle', 'fleet-ready'],
  okey: [
    'okey-rack',
    'okey-pile',
    'okey-indicator',
    'okey-corner-0',
    'okey-corner-2',
    'okey-corner-3',
    'okey-sort-pairs',
    'okey-line',
    'turn',
  ],
  'okey-101': [
    'okey-101-rack',
    'okey-101-pile',
    'okey-101-indicator',
    'okey-101-corner-0',
    'okey-101-corner-1',
    'okey-101-corner-2',
    'okey-101-corner-3',
    'okey-101-rival-1',
    'okey-101-rival-3',
    'okey-101-sort-pairs',
    'okey-101-count',
    'okey-101-slip',
    'okey-101-line',
    'turn',
  ],
  batak: ['batak-hand', 'batak-sheet', 'batak-rival-1', 'turn'],
  pisti: [
    'pisti-hand',
    'pisti-pile',
    'pisti-stock',
    'pisti-sheet',
    'pisti-rival-1',
    'pisti-line',
    'turn',
  ],
  'color-cards': ['cards-deck', 'cards-top', 'turn', 'cards-line'],
};

test.describe('Layout from 320 to 1920 px', () => {
  for (const viewport of VIEWPORTS)
    test(`every screen fits ${viewport.width}x${viewport.height}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      for (const { name, path, ready } of SCREENS) {
        await page.goto(path);
        await expect(page.getByTestId(ready)).toBeVisible();
        const width = await page.evaluate(
          () => document.documentElement.scrollWidth,
        );
        expect(width, `${name} scrolls sideways`).toBeLessThanOrEqual(
          viewport.width,
        );
        for (const id of ON_SCREEN[name] ?? []) {
          const box = (await page.getByTestId(id).boundingBox())!;
          const where = `${name}: ${id} ${JSON.stringify(box)}`;
          expect(box.x, where).toBeGreaterThanOrEqual(-1);
          expect(box.y, where).toBeGreaterThanOrEqual(-1);
          expect(box.x + box.width, where).toBeLessThanOrEqual(
            viewport.width + 1,
          );
          expect(box.y + box.height, where).toBeLessThanOrEqual(
            viewport.height + 1,
          );
        }
      }
    });
});
