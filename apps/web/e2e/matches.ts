import type { Page } from '@playwright/test';
import { chooseAction } from '../../../games/okey/src';
import type { OkeyAction, OkeyView } from '../../../games/okey/src';
import { chooseAction as choose101 } from '../../../games/okey-101/src';
import type {
  Mode,
  Move,
  Okey101Action,
  Okey101View,
} from '../../../games/okey-101/src';

const RESULT = '[data-testid="screen-result"]';

/**
 * For loops that run the page's clock ahead: that costs almost no real time, but files and the
 * bots' worker still take theirs. So nobody gives up before both this many steps and 20 seconds.
 */
export function patience(steps: number): () => boolean {
  const end = Date.now() + 20_000;
  return () => steps-- > 0 || Date.now() < end;
}

/** Presses whatever the table offers until the score paper lies there. Returns the presses made. */
async function playOn(
  page: Page,
  offers: string,
  choose: (count: number, turn: number) => number,
  position?: { readonly x: number; readonly y: number },
  finish = RESULT,
  observe?: () => Promise<void>,
): Promise<number> {
  const result = page.locator(finish);
  const offer = page.locator(offers);
  for (let turn = 0; turn < 2000; turn++) {
    // Bots and moves take the time people need to follow them; here the clock runs ahead. Who lies
    // open in a pairs game watches a whole hand.
    for (
      const more = patience(300);
      more() && !(await result.or(offer.first()).count());
    )
      await page.clock.runFor(500);
    if (await result.count()) return turn;
    await observe?.();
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

export const TAVLA_OFFERS = [
  '[data-testid="tavla-roll"]',
  '[data-target="off"]',
  '[data-testid="tavla-board"]:not(:has([data-target="off"])) [data-target]',
  '[data-testid="tavla-board"]:not(:has([data-target])) [data-from]',
].join(', ');

/** Rolls, picks checkers and points, and bears off whenever that is offered. */
export const playTavla = (page: Page): Promise<number> =>
  playOn(
    page,
    TAVLA_OFFERS + ', [data-testid="tavla-next"]',
    (count, turn) => (turn * 7 + 3) % count,
  );

export const playTavlaGame = (page: Page): Promise<number> =>
  playOn(
    page,
    TAVLA_OFFERS,
    (count, turn) => (turn * 7 + 3) % count,
    undefined,
    '[data-testid="tavla-next"]',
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
  '[data-testid="fleet-ready"]:enabled, [data-testid="fleet-fire"], [data-testid="screen-table"]:not(:has([data-testid="fleet-fire"])) [data-testid="target-sea"] [data-cell]';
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
export const playCards = (
  page: Page,
  observe?: () => Promise<void>,
): Promise<number> =>
  playOn(
    page,
    CARD_OFFERS,
    (count, turn) => turn % count,
    // Only the corner of a card in the hand is free.
    { x: 30, y: 40 },
    undefined,
    observe,
  );

/** What an Okey table asks its player for now: nothing, a draw, a throw or the next deal. */
export const okeyAsks = (page: Page): Promise<string | null> =>
  page
    .locator('[data-testid="okey-table"][data-ask]')
    .evaluateAll((all) => all[0]?.getAttribute('data-ask') ?? null);

/** What a bot would do with what this page shows. */
export async function okeyAdvice(page: Page): Promise<OkeyAction> {
  const seen = await page.evaluate(() => {
    const ids = (selector: string, name: string) =>
      [...document.querySelectorAll(selector)].map((item) =>
        Number(item.getAttribute(name)),
      );
    const discards: number[][] = [[], [], [], []];
    for (const corner of document.querySelectorAll('[data-corner]'))
      for (const tile of corner.querySelectorAll('[data-thrown]'))
        discards[Number(corner.getAttribute('data-corner'))]!.push(
          Number(tile.getAttribute('data-thrown')),
        );
    return {
      discards,
      hand: ids('[data-tile]', 'data-tile').sort((a, b) => a - b),
      indicator: ids('[data-indicator]', 'data-indicator')[0]!,
      seat: ids('[data-own]', 'data-corner')[0]!,
      drawing: !!document.querySelector('[data-ask="draw"]'),
      stock: document.querySelector('[data-testid="okey-pass"]') ? 0 : 1,
    };
  });
  const { hand, seat, discards, indicator, stock, drawing } = seen;
  const view: OkeyView = {
    kind: 'view',
    seat,
    hand,
    table: {
      players: ['a', 'b', 'c', 'd'],
      hand: 1,
      first: 0,
      phase: drawing ? 'draw' : 'discard',
      turn: seat,
      turns: 20,
      indicator,
      stock,
      sizes: [14, 14, 14, 14],
      discards,
      taken: [[], [], [], []],
      scores: [20, 20, 20, 20],
      shown: 0,
      result: null,
      end: null,
    },
  };
  return chooseAction(view)!;
}
/** One tap or two, as the advice says. */
export async function okeyDo(page: Page, action: OkeyAction): Promise<void> {
  if (action.type === 'draw') return page.getByTestId('okey-pile').click();
  if (action.type === 'take') return page.locator('.offer').click();
  if (action.type === 'pass') return page.getByTestId('okey-pass').click();
  if (action.type !== 'discard' && action.type !== 'finish')
    throw new Error('Unexpected ' + action.type);
  await page.locator(`[data-tile="${action.tile}"]`).click();
  await page
    .locator(action.type === 'finish' ? '[data-indicator]' : '[data-own]')
    .click();
}
/** Plays as a bot would, until a hand (or the match) is over. Only the test moves the clock. */
export async function playOkey(
  page: Page,
  hands = Infinity,
  observe?: () => Promise<void>,
): Promise<number> {
  for (let presses = 0, over = 0; presses < 2000; presses++) {
    let asks: string | null = null;
    for (const more = patience(100); more() && !asks;) {
      if (await page.locator(RESULT).count()) return presses;
      asks = await okeyAsks(page);
      if (!asks) await page.clock.runFor(400);
    }
    if (!asks) throw new Error(`Nothing to press after ${presses} presses`);
    await observe?.();
    if (asks === 'deal') {
      if (++over === hands) return presses;
      await page.getByTestId('okey-next').click();
    } else await okeyDo(page, await okeyAdvice(page));
  }
  throw new Error('The match did not end');
}

/** What a 101 table asks for: nothing, a draw, the use of a tile from the left, a throw or a deal. */
export const okey101Asks = (page: Page): Promise<string | null> =>
  page
    .locator('[data-testid="okey-101-table"][data-ask]')
    .evaluateAll((all) => all[0]?.getAttribute('data-ask') ?? null);

/** What a bot would do with what this page shows. */
export async function okey101Advice(page: Page): Promise<Okey101Action> {
  const seen = await page.evaluate(() => {
    const ids = (selector: string, name: string) =>
      [...document.querySelectorAll(selector)].map((item) =>
        Number(item.getAttribute(name)),
      );
    const list = (item: Element, name: string) =>
      item.getAttribute(name)!.split(',').map(Number);
    const discards: number[][] = [[], [], [], []];
    for (const corner of document.querySelectorAll('[data-corner]'))
      for (const tile of corner.querySelectorAll('[data-thrown]'))
        discards[Number(corner.getAttribute('data-corner'))]!.push(
          Number(tile.getAttribute('data-thrown')),
        );
    const table = document.querySelector('[data-testid="okey-101-table"]')!;
    const sets = table.getAttribute('data-opening-sets');
    const pairs = table.getAttribute('data-opening-pairs');
    return {
      discards,
      rows: [...document.querySelectorAll('[data-row]')]
        .sort(
          (a, b) =>
            Number(a.getAttribute('data-row')) -
            Number(b.getAttribute('data-row')),
        )
        .map((row) => ({
          tiles: list(row, 'data-tiles'),
          faces: list(row, 'data-faces'),
          owner: Number(row.getAttribute('data-owner')),
        })),
      hand: ids('[data-tile]', 'data-tile').sort((a, b) => a - b),
      indicator: ids('[data-indicator]', 'data-indicator')[0]!,
      stock: ids('[data-stock]', 'data-stock')[0]!,
      seat: ids('[data-own]', 'data-corner')[0]!,
      drawing: table.getAttribute('data-ask') === 'draw',
      mode: table.getAttribute('data-mode'),
      ...(sets && pairs
        ? { openings: { sets: Number(sets), pairs: Number(pairs) } }
        : {}),
    };
  });
  const { hand, seat, discards, rows, drawing, mode, ...rest } = seen;
  if (!drawing && hand.length === 1) return { type: 'discard', tile: hand[0]! };
  const view: Okey101View = {
    kind: 'view',
    seat,
    hand,
    table: {
      players: ['a', 'b', 'c', 'd'],
      hand: 1,
      handLimit: 9,
      first: 0,
      phase: drawing ? 'draw' : 'discard',
      turn: seat,
      turns: 20,
      sizes: [0, 1, 2, 3].map((i) => (i === seat ? hand.length : 14)),
      discards,
      rows,
      modes: [0, 1, 2, 3].map((i) => (i === seat ? (mode as Mode) : null)),
      fines: [0, 0, 0, 0],
      scores: [0, 0, 0, 0],
      mustDiscard: rows.length === 0 && discards.flat().length === 0,
      firstOpening: false,
      result: null,
      end: null,
      ...rest,
    },
  };
  return choose101(view)!;
}
/** Does it as a person would: sorts before laying, and presses a tile and its place. */
export async function okey101Do(
  page: Page,
  action: Okey101Action,
): Promise<void> {
  const move = async (item: Move) => {
    if (item.type === 'lay') {
      const kind = item.melds[0]!.tiles.length === 2 ? 'pairs' : 'sets';
      await page.getByTestId(`okey-101-sort-${kind}`).click();
      return page.getByTestId(`okey-101-lay-${kind}`).click();
    }
    const tile = page.locator(`[data-tile="${item.tile}"]`);
    if ((await tile.getAttribute('aria-pressed')) === 'false')
      await tile.click();
    await page
      .locator(
        item.type === 'add'
          ? `[data-row-fit="${item.row}"][data-face="${item.face}"]`
          : `.swap[data-row-fit="${item.row}"]`,
      )
      .first()
      .click();
  };
  switch (action.type) {
    case 'draw':
      return page.getByTestId('okey-101-pile').click();
    case 'take':
      await page.locator('.offer').click();
      for (const item of action.moves) await move(item);
      return;
    case 'discard': {
      await page.locator(`[data-tile="${action.tile}"]`).click();
      await page.locator('[data-own]').click();
      // Either the turn passes, or the table asks whether to throw a useful tile after all.
      const anyway = page.getByTestId('okey-101-anyway');
      for (let i = 0; i < 40; i++) {
        if (await anyway.count()) return anyway.click();
        if ((await okey101Asks(page)) !== 'discard') return;
        await page.waitForTimeout(50);
      }
      return;
    }
    case 'lay':
    case 'add':
    case 'swap':
      return move(action);
    default:
      throw new Error('Unexpected ' + action.type);
  }
}
/** Plays as a bot would until so many hands (or the match) are over, or until `stop` says so. */
export async function playOkey101(
  page: Page,
  hands = Infinity,
  stop?: () => Promise<boolean>,
): Promise<number> {
  for (let presses = 0, over = 0; presses < 3000; presses++) {
    let asks: string | null = null;
    for (const more = patience(150); more() && !asks;) {
      if (await page.locator(RESULT).count()) return presses;
      asks = await okey101Asks(page);
      if (!asks) await page.clock.runFor(400);
    }
    if (!asks) throw new Error(`Nothing to press after ${presses} presses`);
    if (asks === 'use') throw new Error('A tile was taken without its use');
    if (await stop?.()) return presses;
    if (asks === 'deal') {
      if (++over === hands) return presses;
      await page.getByTestId('okey-101-next').click();
    } else await okey101Do(page, await okey101Advice(page));
  }
  throw new Error('The match did not end');
}

/** What a Pişti table asks its player for now: nothing, a card or the next deal. */
export const pistiAsks = (page: Page): Promise<string | null> =>
  page
    .locator('[data-testid="pisti-table"][data-ask]')
    .evaluateAll((all) => all[0]?.getAttribute('data-ask') ?? null);

/** Takes the pile with an equal card, else with a jack, else throws the first other card. */
export async function pistiAdvice(page: Page): Promise<number> {
  const { hand, top } = await page.evaluate(() => ({
    hand: [...document.querySelectorAll('[data-card]')].map((card) =>
      Number(card.getAttribute('data-card')),
    ),
    top: document.querySelector('[data-top]')?.getAttribute('data-top'),
  }));
  const isJack = (card: number) => card % 13 === 10;
  const equal = hand.find((card) => top && card % 13 === Number(top) % 13);
  const jack = top ? hand.find(isJack) : undefined;
  return (
    equal ?? jack ?? hand.find((card) => !isJack(card)) ?? hand.find(isJack)!
  );
}
/** Plays until so many hands (or the match) are over. Only the test moves the clock. */
export async function playPisti(page: Page, hands = Infinity): Promise<number> {
  for (let presses = 0, over = 0; presses < 2000; presses++) {
    let asks: string | null = null;
    for (const more = patience(100); more() && !asks;) {
      if (await page.locator(RESULT).count()) return presses;
      asks = await pistiAsks(page);
      if (!asks) await page.clock.runFor(400);
    }
    if (!asks) throw new Error(`Nothing to press after ${presses} presses`);
    if (asks === 'deal') {
      if (++over === hands) return presses;
      await page.getByTestId('pisti-next').click();
    } else
      await page.locator(`[data-card="${await pistiAdvice(page)}"]`).click();
  }
  throw new Error('The match did not end');
}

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

export const BATAK_OFFERS =
  '[data-ask] :is([data-testid="batak-pass"],[data-testid="batak-trump"],[data-card][aria-disabled=false],[data-testid="batak-next"]), ' +
  // Without a pass there has to be a bid.
  '[data-ask="bid"]:not(:has([data-testid="batak-pass"])) [data-testid="batak-bid"]';
export const playBatak = (page: Page) => playOn(page, BATAK_OFFERS, () => 0);
