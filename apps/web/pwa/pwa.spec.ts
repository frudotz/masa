import { setTimeout as delay } from 'node:timers/promises';
import { expect, test, type Page } from '@playwright/test';
import { seedRandom } from '../e2e/matches';
import { launchOptions } from '../../../packages/network/browser/table';
import { startSite, type Base } from './test-site';

test.use({
  launchOptions: [
    ({ browserName }, use) => use(launchOptions(browserName)),
    { scope: 'worker' },
  ],
  reducedMotion: 'reduce',
});
test.setTimeout(90_000);

const games = [
  ['race-board', 'race-board'],
  ['fleet', 'fleet-board'],
  ['chess', 'chess-board'],
  ['color-cards', 'cards-hand'],
  ['checkers', 'checkers-board'],
  ['backgammon', 'tavla-board'],
  ['okey', 'okey-rack'],
  ['okey-101', 'okey-101-rack'],
  ['batak', 'batak-hand'],
  ['pisti', 'pisti-hand'],
] as const;
type Game = (typeof games)[number];
type Site = Awaited<ReturnType<typeof startSite>>;
type Release = Awaited<ReturnType<Site['release']>>;
let site: Site;

test.beforeAll(async () => {
  site = await startSite();
});
test.afterAll(() => site?.stop());
test.beforeEach(() => site.reset());

function cacheName(release: Release): string {
  return `masa-pwa-${encodeURIComponent(release.base)}-${release.version}`;
}

async function cachedPaths(page: Page, release: Release) {
  return page.evaluate(async (name) => {
    if (!(await caches.has(name))) return [];
    return (await (await caches.open(name)).keys()).map(
      ({ url }) => new URL(url).pathname,
    );
  }, cacheName(release));
}

async function warm(page: Page, release: Release) {
  expect(release.optional.length).toBeGreaterThan(0);
  await expect
    .poll(() => cachedPaths(page, release), { timeout: 15_000 })
    .toEqual(
      expect.arrayContaining(release.all.map((path) => release.base + path)),
    );
}

async function controlled(page: Page) {
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller?.state))
    .toBe('activated');
}

async function home(page: Page, release: Release, origin = site.origin) {
  await page.goto(origin + release.base);
  await expect(page.getByTestId('screen-home')).toBeVisible();
  await expect(page.locator('meta[name="test-release"]')).toHaveAttribute(
    'content',
    release.variant,
  );
}

async function begin(page: Page, game: Game) {
  await page.getByTestId(`home-game-${game[0]}`).click();
  await page.getByTestId('room-start').click();
  await expect(page.getByTestId(game[1])).toBeVisible();
}

async function move(page: Page, game: Game) {
  switch (game[0]) {
    case 'race-board':
      await page.getByTestId('race-die').click();
      await expect(page.locator('.log li').first()).toBeVisible();
      break;
    case 'backgammon':
      await page.getByTestId('tavla-roll').click();
      await expect(page.locator('.log li').first()).toBeVisible();
      break;
    case 'okey':
    case 'okey-101': {
      await page.getByTestId(`${game[0]}-tile`).first().click();
      await page.getByTestId(`${game[0]}-corner-0`).click();
      await expect(
        page.getByTestId(`${game[0]}-corner-0`).locator('[data-thrown]'),
      ).toHaveCount(1);
      break;
    }
    case 'batak':
      await page.getByTestId('batak-pass').click();
      await expect(page.getByTestId('batak-pass')).toHaveCount(0);
      break;
    case 'pisti':
      await expect(
        page.locator('[data-testid="pisti-table"][data-ask="play"]'),
      ).toBeVisible();
      await page.getByTestId('pisti-card').first().click();
      await expect(page.getByTestId('pisti-card')).toHaveCount(3);
      break;
    case 'fleet':
      await page.getByTestId('fleet-ready').click();
      await expect(page.getByTestId('target-sea')).toBeVisible();
      break;
    case 'color-cards': {
      const hand = page.getByTestId('cards-hand').locator('li');
      const before = await hand.count();
      const deck = page.getByTestId('cards-deck');
      if ((await deck.getAttribute('aria-disabled')) === 'false') {
        await deck.click();
        await expect(hand).toHaveCount(before + 1);
      } else {
        const card = page.getByTestId('card-playable').first();
        await card.focus();
        await card.press('Enter');
        await card.press('Enter');
        const colors = page.getByTestId('cards-colours');
        if (await colors.isVisible())
          await colors.getByRole('button').first().click();
        await expect(hand).toHaveCount(before - 1);
      }
      break;
    }
    default: {
      const piece = page.locator('.piece[role="button"]').first();
      const square = await piece.getAttribute('data-square');
      await piece.click();
      await page.locator('[data-target]').first().click();
      await expect(page.locator(`.piece[data-square="${square}"]`)).toHaveCount(
        0,
      );
    }
  }
}

for (const base of ['/', '/masa/'] as const satisfies readonly Base[]) {
  test.describe(base, () => {
    test('fresh visits update while old tabs keep their match and every lazy game', async ({
      page,
      context,
    }) => {
      const a = await site.release(base, 'A');
      const b = await site.release(base, 'B');
      site.publish(a);
      await home(page, a);
      await controlled(page);
      await warm(page, a);

      const old = await context.newPage();
      await home(old, a);
      const lazyRequests: string[] = [];
      old.on('request', (request) =>
        lazyRequests.push(new URL(request.url()).pathname),
      );
      await begin(page, games[2]);
      let navigation = 0;
      page.on('framenavigated', () => navigation++);

      site.publish(b);
      expect(
        a.optional
          .filter((path) => path.endsWith('.js'))
          .every((path) => !b.all.includes(path)),
      ).toBe(true);
      const fresh = await context.newPage();
      await home(fresh, b);
      await expect
        .poll(() =>
          page.evaluate(
            async () =>
              (await navigator.serviceWorker.getRegistration())?.waiting?.state,
          ),
        )
        .toBe('installed');
      await move(page, games[2]);
      expect(navigation).toBe(0);

      for (const game of games) {
        await begin(old, game);
        await old.goBack();
        await old.goBack();
        await expect(old.getByTestId('screen-home')).toBeVisible();
      }
      expect(
        lazyRequests.some((path) =>
          a.optional.includes(path.slice(base.length)),
        ),
      ).toBe(true);
      await expect(old.locator('meta[name="test-release"]')).toHaveAttribute(
        'content',
        'A',
      );
    });

    test('a normal visit recovers from a startup exception', async ({
      page,
    }) => {
      const broken = await site.release(base, 'broken');
      const b = await site.release(base, 'B');
      site.publish(broken);
      const failed = page.waitForEvent('pageerror', {
        predicate: (error) =>
          error.message.includes('PWA test startup failure'),
      });
      await page.goto(site.origin + base);
      await failed;
      await expect(page.getByTestId('screen-home')).toHaveCount(0);
      await controlled(page);
      await expect
        .poll(() => cachedPaths(page, broken))
        .toContain(base + 'index.html');

      site.publish(b);
      await home(page, b);
    });

    test('kill immediately removes only its own caches and keeps the running match', async ({
      page,
      context,
    }) => {
      const a = await site.release(base, 'A');
      const kill = await site.release(base, 'kill');
      const other = await site.release(base === '/' ? '/masa/' : '/', 'A');
      site.publish(a);
      site.publish(other);
      await home(page, a);
      await controlled(page);
      await warm(page, a);
      // Keep a cache from a real build at the other base on this same origin.
      const neighbor = await context.newPage();
      await home(neighbor, other);
      await warm(neighbor, other);
      await neighbor.close();
      await page.evaluate(() =>
        caches.open('unrelated-static-cache').then(() => undefined),
      );
      await begin(page, games[2]);
      let navigation = 0;
      page.on('framenavigated', () => navigation++);

      site.publish(kill);
      const fresh = await context.newPage();
      await home(fresh, kill);
      await expect
        .poll(() =>
          fresh.evaluate(
            async (scope) =>
              (await navigator.serviceWorker.getRegistrations()).some(
                (registration) => registration.scope === scope,
              ),
            site.origin + base,
          ),
        )
        .toBe(false);
      const names = await fresh.evaluate(() => caches.keys());
      expect(
        names.filter((name) =>
          name.startsWith(`masa-pwa-${encodeURIComponent(base)}-`),
        ),
      ).toEqual([]);
      expect(names).toEqual(
        expect.arrayContaining([cacheName(other), 'unrelated-static-cache']),
      );
      await move(page, games[2]);
      expect(navigation).toBe(0);
      await fresh.goto(site.origin + base + 'settings');
      await expect(fresh.getByTestId('screen-settings')).toBeVisible();
    });

    test('one visit warms all bot games and rules, with a fixed network footprint', async ({
      page: old,
      browser,
    }) => {
      // Give the sample its own origin so background updates from other cases
      // cannot appear in this visit's request count.
      const visit = await startSite();
      const visitor = await browser.newContext({ reducedMotion: 'reduce' });
      try {
        const a = await visit.release(base, 'A');
        const b = await visit.release(base, 'B');
        visit.publish(a);
        await home(old, a, visit.origin);
        await controlled(old);
        await warm(old, a);
        await old.context().close();
        visit.publish(b);
        const page = await visitor.newPage();
        await seedRandom(page, 7);
        visit.requests.length = 0;
        await home(page, b, visit.origin);
        await warm(page, b);
        await controlled(page);
        // Browsers can schedule their own startup refresh after installing a worker.
        // Include it in the visit budget before observing an idle window.
        await delay(1_000);
        const requests = [...visit.requests];
        const allowed = new Set([
          base,
          base + 'index.html',
          base + 'sw.js',
          '/favicon.ico',
          base + 'manifest.webmanifest',
          base + 'icon.svg',
          ...b.all.map((path) => base + path),
        ]);
        expect(requests.filter((request) => !allowed.has(request))).toEqual([]);
        expect(requests.length).toBeLessThanOrEqual(
          b.all.length + 2 * b.shell.length + 8,
        );
        await delay(4_000);
        expect(visit.requests).toEqual(requests);

        visit.goOffline();
        await home(page, b, visit.origin);
        for (const game of games) {
          await begin(page, game);
          await move(page, game);
          await page.goto(visit.origin + base + 'rules/' + game[0]);
          await expect(page.getByTestId('rules-text')).toBeVisible();
          await home(page, b, visit.origin);
        }
        await page.goto(visit.origin + base + 'settings');
        await expect(page.getByTestId('screen-settings')).toBeVisible();
        await page.getByTestId('settings-locale').selectOption('en');
        await page.reload();
        await expect(page.locator('html')).toHaveAttribute('lang', 'en');
        await expect(page.getByTestId('screen-settings')).toBeVisible();
      } finally {
        await visitor.close();
        await visit.stop();
      }
    });

    test('a game that has not been warmed offers a localized reload', async ({
      page,
    }) => {
      const a = await site.release(base, 'A');
      const b = await site.release(base, 'B');
      site.publish(a);
      expect(a.optional).toContain(a.chessChunk);
      site.missing.add(base + a.chessChunk);
      await home(page, a);
      await controlled(page);
      await expect
        .poll(() => cachedPaths(page, a))
        .toEqual(
          expect.arrayContaining(
            a.all
              .filter((path) => path !== a.chessChunk)
              .map((path) => base + path),
          ),
        );
      expect(await cachedPaths(page, a)).not.toContain(base + a.chessChunk);
      site.goOffline();

      await page.getByTestId('home-game-chess').click();
      await page.getByTestId('room-start').click();
      const notice = page.getByTestId('pwa-asset-load-error');
      await expect(notice).toContainText(
        'henüz bu cihazda saklanmamış olabilir',
      );
      await expect(
        notice.getByRole('button', { name: 'Sayfayı yeniden yükle' }),
      ).toBeVisible();

      await page.goto(site.origin + base + 'settings');
      await page.getByTestId('settings-locale').selectOption('en');
      await expect(page.locator('html')).toHaveAttribute(
        'data-preferences-saved',
        'true',
      );
      await home(page, a);
      await page.getByTestId('home-game-chess').click();
      await page.getByTestId('room-start').click();
      await expect(notice).toContainText(
        'may not have been saved on this device yet',
      );

      site.publish(b);
      site.goOnline();
      await notice.getByRole('button', { name: 'Reload page' }).click();
      await expect(page.locator('meta[name="test-release"]')).toHaveAttribute(
        'content',
        'B',
      );
      await expect(page.getByTestId('chess-board')).toBeVisible();
    });

    test('controlled pages use live room HTTP and WebSocket with no CSP violations or fragment leak', async ({
      page,
      context,
    }) => {
      const a = await site.release(base, 'A');
      const b = await site.release(base, 'B');
      const fragment = 'M4SA7K2P.fixtureInviteOnly';
      await context.addInitScript(() => {
        const violations: string[] = [];
        Object.assign(window, { violations });
        window.addEventListener('securitypolicyviolation', (event) =>
          violations.push(event.violatedDirective),
        );
      });
      let loggedFragment = false;
      let requestedFragment = false;
      page.on('console', (message) => {
        loggedFragment ||= message.text().includes(fragment);
      });
      page.on('request', (request) => {
        requestedFragment ||= request.url().includes(fragment);
      });
      site.publish(a);
      await home(page, a);
      await controlled(page);
      site.publish(b);
      await page.goto(`${site.origin}${base}j#${fragment}`);
      await expect(page).toHaveURL(/\/room\/M4SA7K2P$/);
      await expect(page.locator('meta[name="test-release"]')).toHaveAttribute(
        'content',
        'B',
      );
      const manifest = await page.evaluate(async () => {
        const href =
          document.querySelector<HTMLLinkElement>('link[rel=manifest]')!.href;
        return fetch(href).then((response) => response.json());
      });
      expect(manifest).toMatchObject({ start_url: base, scope: base });
      const csp = page.locator('meta[http-equiv="Content-Security-Policy"]');
      await expect(csp).toHaveAttribute(
        'content',
        /manifest-src 'self'; worker-src 'self'$/,
      );
      expect(
        await page.evaluate(() => Reflect.get(window, 'violations')),
      ).toEqual([]);
      await page.goto(site.origin + base + 'play/checkers');
      await controlled(page);
      const create = page.waitForResponse(`${site.service}/v1/create`);
      let receivedFrame = false;
      page.on('websocket', (socket) => {
        if (
          socket
            .url()
            .startsWith(site.service.replace(/^http/, 'ws') + '/v1/socket')
        ) {
          socket.on('framereceived', () => {
            receivedFrame = true;
          });
        }
      });
      await expect(page.locator('html')).toHaveAttribute(
        'data-preferences-saved',
        'true',
      );
      if (await page.getByTestId('invite-name').count())
        await page.getByTestId('invite-name').fill('Ada');
      await page.getByTestId('room-invite').click();
      const response = await create;
      expect(response.ok()).toBe(true);
      expect(response.fromServiceWorker()).toBe(false);
      await expect.poll(() => receivedFrame).toBe(true);
      await expect(page.getByTestId('room-code')).toBeVisible();
      const keys = await page.evaluate(async () =>
        (
          await Promise.all(
            (await caches.keys()).map(async (name) =>
              (await (await caches.open(name)).keys()).map(({ url }) => url),
            ),
          )
        ).flat(),
      );
      expect(
        keys.some(
          (key) =>
            key.includes(fragment) ||
            key.startsWith(site.service) ||
            new URL(key).pathname.endsWith('/j'),
        ),
      ).toBe(false);
      expect(site.requests.some((request) => request.includes(fragment))).toBe(
        false,
      );
      expect(requestedFragment).toBe(false);
      expect(loggedFragment).toBe(false);
      expect(
        await page.evaluate(() => Reflect.get(window, 'violations')),
      ).toEqual([]);
    });

    test('a missing install asset never activates a partial cache', async ({
      page,
      context,
    }) => {
      const a = await site.release(base, 'A');
      const b = await site.release(base, 'B');
      site.publish(a);
      await home(page, a);
      await controlled(page);
      await page.evaluate(async () => {
        const registration = (await navigator.serviceWorker.getRegistration())!;
        registration.addEventListener('updatefound', () => {
          const candidate = registration.installing!;
          candidate.addEventListener('statechange', () => {
            document.documentElement.dataset['candidate'] = candidate.state;
          });
        });
      });
      const font = b.shell.find((path) => path.endsWith('.woff2'))!;
      site.missing.add(base + font);
      site.publish(b);
      const fresh = await context.newPage();
      await home(fresh, b);
      await expect(page.locator('html')).toHaveAttribute(
        'data-candidate',
        'redundant',
      );
      expect(await cachedPaths(page, b)).toEqual([]);
      expect(await cachedPaths(page, a)).toContain(base + 'index.html');
      await controlled(page);
    });

    test('a page opened while the worker activates still stores every game', async ({
      page,
    }) => {
      const a = await site.release(base, 'A');
      site.publish(a);
      await home(page, a);
      await page.goto('about:blank');
      await home(page, a);
      await warm(page, a);
    });

    test('a first install that was cut short is tried once more', async ({
      page,
    }) => {
      const a = await site.release(base, 'A');
      site.publish(a);
      const font = base + a.shell.find((path) => path.endsWith('.woff2'))!;
      site.missing.add(font);
      await page.addInitScript(() => {
        const { serviceWorker } = navigator;
        const register = serviceWorker.register.bind(serviceWorker);
        serviceWorker.register = async (...args) => {
          const registration = await register(...args);
          const worker = registration.installing;
          worker?.addEventListener('statechange', () => {
            document.documentElement.dataset['first'] ??= worker.state;
          });
          return registration;
        };
      });
      await home(page, a);
      await expect(page.locator('html')).toHaveAttribute(
        'data-first',
        'redundant',
      );
      site.missing.delete(font);
      await warm(page, a);
    });

    test('a request that gets no answer opens the stored page', async ({
      page,
    }) => {
      const a = await site.release(base, 'A');
      site.publish(a);
      await home(page, a);
      await warm(page, a);
      await controlled(page);
      site.stalled.add(base + 'play/chess');
      await page.goto(site.origin + base + 'play/chess', { timeout: 12_000 });
      await expect(page.getByTestId('room-start')).toBeVisible();
    });

    test('a rejected runtime cache write still delivers a playable game', async ({
      page,
    }) => {
      const quota = await site.release(base, 'quota');
      site.publish(quota);
      // Disable warming so the game must use fetch's network path and failing put.
      await page.addInitScript(() =>
        Object.defineProperty(navigator, 'connection', {
          value: { saveData: true },
        }),
      );
      await home(page, quota);
      await expect
        .poll(() => cachedPaths(page, quota))
        .toContain(base + 'index.html');
      await controlled(page);
      // This worker, not an older one, answers the page and fails to store.
      expect(
        await page.evaluate(
          async () =>
            navigator.serviceWorker.controller ===
            (await navigator.serviceWorker.getRegistration())?.active,
        ),
      ).toBe(true);
      await begin(page, games[2]);
      await move(page, games[2]);
      expect(await cachedPaths(page, quota)).not.toEqual(
        expect.arrayContaining(quota.optional.map((path) => base + path)),
      );
      await expect(page.getByTestId('pwa-asset-load-error')).toHaveCount(0);
    });
  });
}
