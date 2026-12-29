import type { Page } from '@playwright/test';

const RESULT = '[data-testid="screen-result"]';

/** Presses whatever the table offers until the score paper lies there. Returns the presses made. */
async function playOn(
  page: Page,
  offers: string,
  choose: (count: number, turn: number) => number,
  position?: { readonly x: number; readonly y: number },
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
      .click({ timeout: 2_000, ...(position && { position }) })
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

/** Rolls, picks checkers and points, and bears off whenever that is offered. */
export const playTavla = (page: Page): Promise<number> =>
  playOn(
    page,
    [
      '[data-testid="tavla-roll"]',
      '[data-target="off"]',
      '[data-testid="tavla-board"]:not(:has([data-target="off"])) [data-target]',
      '[data-testid="tavla-board"]:not(:has([data-target])) [data-from]',
    ].join(', '),
    (count, turn) => (turn * 7 + 3) % count,
  );

/** Picks pieces and squares in a fixed but varied order. */
export const playBoard = (page: Page): Promise<number> =>
  playOn(
    page,
    '[data-target], [data-testid$="-board"]:not(:has([data-target])) .piece[role="button"], [data-testid^="promote-"]',
    (count, turn) => (turn * 7 + 3) % count,
  );

/** What a player of the fleet can press. Small squares are aimed at first. */
export const FLEET_OFFERS =
  '[data-testid="fleet-ready"]:enabled, [data-testid="fleet-fire"], [data-testid="target-sea"]:not(:has([data-testid="fleet-fire"])) [data-cell]';
/** Shoots along a fixed pattern. */
export const playFleet = (page: Page): Promise<number> =>
  playOn(page, FLEET_OFFERS, (count, turn) => (turn * 7 + 3) % count);

/** What a player of the cards can press: a card that fits, else the deck. */
export const CARD_OFFERS = [
  '[data-colour]',
  '[data-testid="cards-announce"]',
  '.cloth:not(:has([data-colour], [data-testid="cards-announce"], [aria-pressed="true"])) [data-testid="card-playable"]',
  '.cloth:not(:has([data-colour], [data-testid="cards-announce"])) [data-testid="card-playable"][aria-pressed="true"]',
  '.cloth:not(:has([data-testid="card-playable"])) [data-testid="cards-deck"][aria-disabled="false"]',
].join(', ');
/** Plays what fits, says "tek kart", names colours in turn and draws when nothing fits. */
export const playCards = (page: Page): Promise<number> =>
  playOn(
    page,
    CARD_OFFERS,
    (count, turn) => turn % count,
    // Only the corner of a card in the hand is free.
    { x: 30, y: 40 },
  );

/** The same cards and layouts on every run: replaces the random source of the page. */
export const seedRandom = (page: Page, seed: number): Promise<unknown> =>
  page.addInitScript((start) => {
    let state = start;
    crypto.getRandomValues = <T extends ArrayBufferView | null>(into: T): T => {
      if (!into) return into;
      const bytes = new Uint8Array(
        into.buffer,
        into.byteOffset,
        into.byteLength,
      );
      for (let i = 0; i < bytes.length; i++) {
        state = (Math.imul(state, 1664525) + 1013904223) | 0;
        bytes[i] = state >>> 24;
      }
      return into;
    };
  }, seed);
