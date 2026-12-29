/* A build of the real product that talks to the local room service, and two players in it. */
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from '@playwright/test';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { build } from 'vite';
import { startLab } from '../../../workers/signaling/test/lab';

const web = fileURLToPath(new URL('..', import.meta.url));
const TYPES: Readonly<Record<string, string>> = {
  '.css': 'text/css',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

export async function startProduct(rate = 1_000) {
  const output = mkdtempSync(join(tmpdir(), 'masa-online-'));
  const server = createServer((request, response) => {
    const path = normalize(new URL(request.url!, 'http://x').pathname);
    const file = extname(path) ? path : '/index.html';
    void readFile(join(output, file)).then(
      (body) => {
        response.setHeader(
          'Content-Type',
          TYPES[extname(file)] ?? 'text/plain',
        );
        response.end(body);
      },
      () => {
        response.statusCode = 404;
        response.end();
      },
    );
  });
  // A real address: WebRTC and local services are not offered to mocked pages.
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve()),
  );
  const site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  // All players of a file share one address and open more rooms a minute than a home does. The real
  // limits are tested with the service itself, and with one full room.
  const lab = await startLab({ vars: { ALLOWED_ORIGINS: site }, rate });
  const service = (await lab.mf.ready).origin;
  process.env['VITE_ROOM_SERVICE'] = service;
  try {
    await build({
      root: web,
      configFile: join(web, 'vite.config.ts'),
      logLevel: 'silent',
      build: { outDir: output, emptyOutDir: true },
    });
  } finally {
    delete process.env['VITE_ROOM_SERVICE'];
  }
  return {
    site,
    service,
    lab,
    async stop() {
      server.closeAllConnections();
      server.close();
      await lab.stop();
      rmSync(output, { recursive: true, force: true });
    },
  };
}
export type Product = Awaited<ReturnType<typeof startProduct>>;

export interface Player {
  readonly page: Page;
  /** Everything the page wrote to its console, and its errors. */
  readonly messages: string[];
  readonly problems: string[];
  close(): Promise<void>;
}

/**
 * Players on one computer find each other without a STUN server, and no test may ask one outside.
 * Every context that enters a room needs this.
 */
export const stayLocal = (context: BrowserContext) =>
  context.addInitScript(() => {
    globalThis.RTCPeerConnection = class extends RTCPeerConnection {
      constructor(configuration?: RTCConfiguration) {
        super({ ...configuration, iceServers: [] });
      }
    };
  });

/** One browser context: its own storage, so another person. */
export async function player(
  browser: Browser,
  width = 1280,
  serviceWorkers: 'allow' | 'block' = 'allow',
): Promise<Player> {
  const context = await browser.newContext({
    viewport: { width, height: width < 600 ? 844 : 800 },
    reducedMotion: 'reduce',
    locale: 'tr-TR',
    serviceWorkers,
  });
  await stayLocal(context);
  await context.addInitScript(() => {
    // Reading the real clipboard needs a permission that only Chromium can be given.
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          (globalThis as { copied?: string }).copied = text;
        },
      },
    });
  });
  const page = await context.newPage();
  const messages: string[] = [];
  const problems: string[] = [];
  page.on('console', (message) => messages.push(message.text()));
  page.on('pageerror', (error) => problems.push(error.message));
  return { page, messages, problems, close: () => context.close() };
}

/** The host asks for a room and copies its link. */
export async function openRoom(
  page: Page,
  site: string,
  game = 'checkers',
): Promise<string> {
  await page.goto(`${site}/play/${game}`);
  await expect(page.locator('html')).toHaveAttribute(
    'data-preferences-saved',
    'true',
  );
  if (await page.getByTestId('invite-name').count())
    await page.getByTestId('invite-name').fill('Ada');
  await page.getByTestId('room-invite').click();
  await expect(page.getByTestId('room-code')).toBeVisible();
  await page.getByTestId('room-copy-link').click();
  await expect
    .poll(() => page.evaluate(() => (globalThis as { copied?: string }).copied))
    .toContain('/j#');
  return page.evaluate(() => (globalThis as { copied?: string }).copied!);
}

/* Playwright's WebKit finds no direct path on one computer, so the match goes over the relay,
   which steps in only after some seconds. */
export const CONNECT = { timeout: 30_000 };

export async function enter(page: Page, name: string): Promise<void> {
  await page.getByTestId('door-name-input').fill(name);
  await page.getByTestId('door-knock').click();
}

/** Guest says ready, host starts, both get the board. */
export async function begin(
  host: Page,
  guest: Page,
  board: string,
): Promise<void> {
  await guest.getByTestId('room-ready').click();
  await host.getByTestId('room-start').click();
  // After a match played at test speed the relay holds messages back until the minute is over.
  for (const page of [host, guest])
    await expect(page.getByTestId(board)).toBeVisible({ timeout: 80_000 });
}

const OFFERS =
  '[data-target], [data-testid$="-board"]:not(:has([data-target])) .piece[role="button"], [data-testid^="promote-"]';

/** The pieces on the board, by square: the same for both players of a match. */
export const pieces = (page: Page) =>
  page
    .locator('.piece[data-square]')
    .evaluateAll((all) =>
      all
        .map((piece) => Number(piece.getAttribute('data-square')))
        .sort((a, b) => a - b),
    );

/** One move on a checkers board by whoever is on turn. Returns the page that moved. */
export async function moveOnce(
  players: readonly Page[],
  turn = 0,
): Promise<Page> {
  for (let tries = 0; tries < 300; tries++) {
    for (const page of players) {
      const offers = page.locator(OFFERS);
      const count = await offers.count();
      if (count === 0) continue;
      const offer = offers.nth((turn * 7 + 3) % count);
      // Pressing a piece only picks it up; pressing a target is the move.
      const moves = (await offer.getAttribute('data-target')) !== null;
      const before = await pieces(players[0]!);
      await offer.click({ timeout: 2_000 });
      if (!moves) continue;
      await expect.poll(() => pieces(players[0]!)).not.toEqual(before);
      return page;
    }
    await players[0]!.waitForTimeout(20);
  }
  throw new Error('Nobody can move');
}

/** Both play in turns until the score paper lies on both tables. */
export async function playMatch(players: readonly Page[]): Promise<void> {
  const over = (page: Page) => page.getByTestId('screen-result').count();
  for (let turn = 0; turn < 3000; turn++) {
    if ((await Promise.all(players.map(over))).every(Boolean)) return;
    let pressed = false;
    for (const page of players) {
      const offers = page.locator(OFFERS);
      const count = await offers.count();
      if (count === 0) continue;
      pressed = true;
      // The offer can go away between counting and pressing.
      await offers
        .nth((turn * 7 + 3) % count)
        .click({ timeout: 2_000 })
        .catch(() => undefined);
    }
    if (!pressed) await players[0]!.waitForTimeout(50);
  }
  throw new Error('The match did not end');
}

/** Both play whatever Tavla offers them until `turns` pairs have been played or passed. */
export async function playTavla(
  players: readonly Page[],
  turns: number,
): Promise<void> {
  let whose = await players[0]!.getByTestId('turn').innerText();
  for (let i = 0, done = 0; i < 600; i++) {
    const now = await players[0]!.getByTestId('turn').innerText();
    if (now !== whose && ++done === turns) return;
    whose = now;
    let pressed = false;
    for (const page of players) {
      const offers = page.locator(
        '[data-testid="tavla-roll"], [data-target], [data-testid="tavla-board"]:not(:has([data-target])) [data-from]',
      );
      const count = await offers.count();
      if (count === 0) continue;
      pressed = true;
      await offers
        .nth((i * 7 + 3) % count)
        .click({ timeout: 2_000 })
        .catch(() => undefined);
    }
    if (!pressed) await players[0]!.waitForTimeout(100);
  }
  throw new Error('Tavla does not go on');
}

/** What a screen reader hears of all points, the bar and the troughs. */
export const tavlaSpots = (page: Page): Promise<string[]> =>
  page
    .getByTestId('tavla-board')
    .locator('[role="img"], [role="button"]')
    .evaluateAll((all) =>
      all.map((spot) => spot.getAttribute('aria-label') ?? ''),
    );
