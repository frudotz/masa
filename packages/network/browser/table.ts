import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import type { Browser, LaunchOptions, Page } from '@playwright/test';
import { build } from 'esbuild';
import { startLab } from '../../../workers/signaling/test/lab';
import type { Lab } from '../../../workers/signaling/test/lab';
import type { SessionSnapshot } from '../src/index';
import type { table as Table, Way } from './page';

declare const table: typeof Table;

/** Lets two pages of one computer connect over loopback without a permission for the microphone. */
export function launchOptions(browserName: string): LaunchOptions {
  if (browserName === 'chromium')
    return { args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] };
  if (browserName !== 'firefox') return {};
  const firefoxUserPrefs = {
    'media.peerconnection.ice.obfuscate_host_addresses': false,
    'media.peerconnection.ice.loopback': true,
  };
  if (process.platform !== 'darwin') return { firefoxUserPrefs };
  // See docs/research/R-03-addendum.md.
  const home = mkdtempSync(join(tmpdir(), 'masa-firefox-'));
  for (const folder of ['Application Support', 'Caches'])
    mkdirSync(join(home, 'Library', folder, 'Firefox'), { recursive: true });
  const env = { ...process.env, HOME: home, CFFIXED_USER_HOME: home };
  return { firefoxUserPrefs, env: env as Record<string, string> };
}

/** The page on its own origin, and the real Worker on another one, both on this computer. */
export async function startSite(entry = 'page.ts') {
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL(entry, import.meta.url))],
    bundle: true,
    format: 'esm',
    write: false,
  });
  const script = outputFiles[0]!.text;
  const server = createServer(({ url }, response) => {
    const isScript = url === '/page.js';
    response.setHeader(
      'Content-Type',
      isScript ? 'text/javascript' : 'text/html',
    );
    response.end(
      isScript
        ? script
        : '<!doctype html><title>Table</title><script type="module" src="/page.js"></script>',
    );
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve()),
  );
  // Firefox offers only the address it reached this page from, and ::1 does not count.
  const site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { site, stop: () => server.close() };
}
export type Site = Awaited<ReturnType<typeof startSite>>;

/** One browser context: its own storage, so another player. */
export class Player {
  constructor(
    readonly page: Page,
    private readonly place: Place,
    private readonly way: Way,
  ) {
    page.on('websocket', (socket) =>
      socket.on('framesent', ({ payload }) => {
        if (typeof payload !== 'string') return;
        const type = /^\{"type":"(description|candidates)"/.exec(payload)?.[1];
        if (type) this.signals.push(type);
      }),
    );
  }
  /** Kinds of the signaling messages this player has sent. */
  readonly signals: string[] = [];

  /** Loads the page. After the first time this is a reload. */
  async load(): Promise<void> {
    await this.page.goto(this.place.site);
    await this.page.waitForFunction(() => 'table' in globalThis);
    await this.page.evaluate(([service, way]) => table.open(service, way), [
      this.place.service,
      this.way,
    ] as const);
  }
  async reload(): Promise<void> {
    await this.load();
    const resumed = await this.page.evaluate(() => table.session.resume());
    if (!resumed) throw new Error('No seat to resume');
  }
  now(): Promise<SessionSnapshot> {
    return this.page.evaluate(() => table.now);
  }
  /** Waits for a state of the match. */
  async until(
    wish: Partial<{
      status: SessionSnapshot['matchStatus'];
      mode: SessionSnapshot['mode'];
      revision: number;
    }>,
    timeout = 15_000,
  ): Promise<void> {
    try {
      await this.page.waitForFunction(
        ({ status, mode, revision }) => {
          const { now } = table;
          return (
            (!status || now.matchStatus === status) &&
            (!mode || now.mode === mode) &&
            (now.match?.revision ?? 0) >= (revision ?? 0)
          );
        },
        wish,
        { timeout },
      );
    } catch (error) {
      if (this.page.isClosed()) throw error;
      const { mode, matchStatus, service, match } = await this.now();
      const text = JSON.stringify({ mode, matchStatus, service, match });
      throw new Error(`Expected ${JSON.stringify(wish)}, but got ${text}`, {
        cause: error,
      });
    }
  }
  skip(ms: number): Promise<void> {
    return this.page.evaluate((ms) => table.clock.skip(ms), ms);
  }
  autoplay(): Promise<void> {
    return this.page.evaluate(() => void table.autoplay());
  }
  goOn(): Promise<boolean> {
    return this.page.evaluate(() => table.session.continueWithoutSeat());
  }
}
type Place = { readonly site: string; readonly service: string };

/** `THROTTLE=12` makes each Chromium page 1 to 12 times slower, like a table of unequal phones. */
async function slowDown(browser: Browser, page: Page): Promise<void> {
  const most = Number(process.env['THROTTLE'] ?? 1);
  if (most <= 1 || browser.browserType().name() !== 'chromium') return;
  const rate = 1 + Math.random() * (most - 1);
  const devtools = await page.context().newCDPSession(page);
  await devtools.send('Emulation.setCPUThrottlingRate', { rate });
  test.info().annotations.push({ type: 'slower', description: String(rate) });
}

/** A table where everybody has joined by link and the match has started. */
export async function sitDown(
  browser: Browser,
  { site }: Site,
  size: number,
  way: Way,
): Promise<{ lab: Lab; players: Player[] }> {
  const lab = await startLab({ vars: { ALLOWED_ORIGINS: site } });
  const service = (await lab.mf.ready).origin;
  const players = await Promise.all(
    Array.from({ length: size }, async () => {
      const context = await browser.newContext();
      const page = await context.newPage();
      await slowDown(browser, page);
      const player = new Player(page, { site, service }, way);
      await player.load();
      return player;
    }),
  );
  const [host, ...guests] = players as [Player, ...Player[]];
  const invite = await host.page.evaluate(async () => {
    const { secret } = await table.create();
    return { roomId: table.now.room!, secret };
  });
  // One after the other, so that seat numbers follow the order here.
  for (const [index, guest] of guests.entries())
    await guest.page.evaluate(
      async ([invite, playerName]) => {
        await table.session.joinByInvite({ ...invite, playerName });
        // Nobody can say yes to a table before it is there.
        await new Promise<void>((resolve) => {
          const stop = table.session.subscribe(({ gameId }) => {
            if (gameId === null) return;
            queueMicrotask(() => stop());
            resolve();
          });
        });
        table.session.setReady(true);
      },
      [invite, 'Guest ' + (index + 1)] as const,
    );
  await host.page.waitForFunction(
    (size) =>
      table.now.seats.length === size && table.session.startMatch() === null,
    size,
    { timeout: 25_000, polling: 100 },
  );
  await Promise.all(
    players.map((player) => player.until({ status: 'playing' })),
  );
  return { lab, players };
}

/** Waits until everybody has the same committed state, and returns its revision. */
export async function settled(players: readonly Player[]): Promise<number> {
  let revision = 0;
  await expect(async () => {
    const all = await Promise.all(players.map((player) => player.now()));
    revision = all[0]!.match!.revision;
    for (const { match } of all)
      expect(match).toMatchObject({ revision, pending: false });
  }).toPass({ timeout: 15_000, intervals: [20, 50, 100] });
  return revision;
}

/**
 * One move by whoever has the turn, seen by everybody. A seat that still waits for the last move
 * does not know that it has the turn, so all must be level first.
 */
export async function move(players: readonly Player[]): Promise<void> {
  const revision = (await settled(players)) + 1;
  await Promise.all(players.map(({ page }) => page.evaluate(tryToMove)));
  await Promise.all(players.map((player) => player.until({ revision })));
}
/** Runs in the page. Only the seat that has the turn does something. */
export async function tryToMove(): Promise<boolean> {
  const { now, turn } = table;
  const me = now.seats.find(({ isLocal }) => isLocal);
  return me?.seat === turn && table.session.act({ type: 'roll' });
}

/** Everybody plays to the end and has the same log and result. */
export async function finish(players: readonly Player[]) {
  await Promise.all(players.map((player) => player.autoplay()));
  await Promise.all(
    players.map((player) => player.until({ status: 'finished' }, 45_000)),
  );
  return Promise.all(
    players.map(async (player) => (await player.now()).match!),
  );
}
