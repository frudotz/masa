import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { build } from 'vite';
import { launchOptions } from '../../../packages/network/browser/table';
import { startLab } from '../../../workers/signaling/test/lab';
import type { Runtime } from '../src/runtime';

declare const Masa: { Runtime: typeof Runtime };
declare const runtime: Runtime;

test.use({
  launchOptions: [
    ({ browserName }, use) => use(launchOptions(browserName)),
    { scope: 'worker' },
  ],
});

/** Headless test bundle, independent of the UI entry and its asset budget. */
test('the runtime survives a real page reload, rotates and changes games', async ({
  browser,
}) => {
  test.setTimeout(90000);
  const output = await build({
    configFile: false,
    logLevel: 'silent',
    build: {
      write: false,
      lib: {
        entry: fileURLToPath(
          new URL('../src/runtime/index.ts', import.meta.url),
        ),
        formats: ['iife'],
        name: 'Masa',
      },
    },
  });
  const chunk = Array.isArray(output) ? output[0] : output;
  if (!chunk || !('output' in chunk) || chunk.output[0]?.type !== 'chunk')
    throw new Error('Missing runtime bundle');
  const script = chunk.output[0].code;
  // A real address: Chromium keeps a page from a mocked response away from local servers.
  const site = createServer((_, response) => {
    response.setHeader('Content-Type', 'text/html');
    response.end('<!doctype html><title>Runtime</title>');
  });
  await new Promise<void>((resolve) =>
    site.listen(0, '127.0.0.1', () => resolve()),
  );
  const origin = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
  const lab = await startLab({ vars: { ALLOWED_ORIGINS: origin } });
  const service = (await lab.mf.ready).origin;
  const host = await browser.newPage(),
    guest = await browser.newPage();
  const load = async (page: Page) => {
    await page.addScriptTag({ content: script });
    await page.evaluate((service) => {
      Object.assign(globalThis, {
        runtime: new Masa.Runtime({ service, rtc: null }),
      });
    }, service);
  };
  try {
    for (const page of [host, guest]) {
      await page.goto(origin);
      await load(page);
    }
    const invite = await host.evaluate(async () => {
      const { secret } = await runtime.createRoom('checkers', 'A');
      return { roomId: runtime.getSnapshot().room!.room!, secret };
    });
    await guest.evaluate(
      (invite) => runtime.joinByInvite({ ...invite, playerName: 'B' }),
      invite,
    );
    const begin = async (game: string) => {
      await guest.waitForFunction(
        (game) =>
          runtime.getSnapshot().game === game &&
          runtime.getSnapshot().room?.matchStatus === 'lobby',
        game,
      );
      await guest.evaluate(() => runtime.setReady());
      await host.waitForFunction(
        () => runtime.getSnapshot().room?.seats[1]?.ready === true,
      );
      expect(await host.evaluate(() => runtime.startMatch())).toBeNull();
      for (const p of [host, guest])
        await p.waitForFunction(() => !runtime.getSnapshot().busy);
    };
    await begin('checkers');
    for (let revision = 0; revision < 100; revision++) {
      const p = revision % 2 === 0 ? host : guest;
      expect(
        await p.evaluate(() => runtime.act(runtime.getSnapshot().legal[0]!)),
      ).toBe('accepted');
      for (const side of [host, guest])
        await side.waitForFunction(
          (n) => runtime.getSnapshot().revision > n,
          revision,
        );
      if (await host.evaluate(() => !!runtime.getSnapshot().result)) break;
      if (revision === 0) {
        await guest.reload();
        await load(guest);
        expect(await guest.evaluate(() => runtime.resume())).toBe(true);
        for (const side of [host, guest])
          await side.waitForFunction(() => !runtime.getSnapshot().busy);
        expect(await guest.evaluate(() => runtime.getSnapshot().seat)).toBe(1);
      }
    }
    expect(await guest.evaluate(() => !!runtime.getSnapshot().result)).toBe(
      true,
    );
    expect(await host.evaluate(() => runtime.rematch())).toBeNull();
    await begin('checkers');
    expect(await guest.evaluate(() => runtime.getSnapshot().seat)).toBe(0);
    expect(await guest.evaluate(() => runtime.act({ type: 'resign' }))).toBe(
      'accepted',
    );
    for (const side of [host, guest])
      await side.waitForFunction(() => !!runtime.getSnapshot().result);
    expect(await host.evaluate(() => runtime.changeGame('chess'))).toBeNull();
    await begin('chess');
    expect(
      await host.evaluate(() => runtime.getSnapshot().legal.length),
    ).toBeGreaterThan(1);
  } finally {
    await host.close();
    await guest.close();
    await lab.stop();
    site.close();
  }
});
