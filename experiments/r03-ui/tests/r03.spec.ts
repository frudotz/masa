import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { startStaticServer } from '../scripts/static-server.mjs';

const DIST_ROOT_HISTORY = resolve(import.meta.dirname, '../dist/root-history');
const DIST_SUBPATH_HISTORY = resolve(import.meta.dirname, '../dist/subpath-history');
const DIST_ROOT_HASH = resolve(import.meta.dirname, '../dist/root-hash');
const DIST_SUBPATH_HASH = resolve(import.meta.dirname, '../dist/subpath-hash');
const DIST_BASELINE = resolve(import.meta.dirname, '../dist/baseline');
const SCREENSHOT_DIR = resolve(import.meta.dirname, '../tmp/screenshots');

const VIEWPORTS = [
  { name: '320', width: 320, height: 640 },
  { name: '390', width: 390, height: 844 },
  { name: '768', width: 768, height: 1024 },
  { name: '1440', width: 1440, height: 900 }
] as const;

test.describe('R-03 UI PoC Cross-Browser Suite', () => {
  test('1. Catalogue manifests, lazy-loaded game chunks, and zero external requests', async ({ page }) => {
    const server = await startStaticServer({
      distDir: DIST_ROOT_HISTORY,
      basePath: '/',
      mode: 'spa-fallback'
    });

    const requestedUrls: string[] = [];
    const externalUrls: string[] = [];
    page.on('request', (req) => {
      const url = req.url();
      requestedUrls.push(url);
      const parsed = new URL(url);
      if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') {
        externalUrls.push(url);
      }
    });

    try {
      await page.goto(server.baseUrl, { waitUntil: 'networkidle' });

      // Catalogue renders from manifests
      await expect(page.locator('[data-game-card="checkers"]')).toBeVisible();
      await expect(page.locator('[data-game-card="fleet"]')).toBeVisible();
      await expect(page.locator('[data-game-card="race-board"]')).toBeVisible();

      // Unsupported modes must not be shown as active buttons
      await expect(page.getByTestId('play-hotseat-fleet')).toHaveCount(0);
      await expect(page.getByTestId('play-bot-race-board')).toHaveCount(0);
      await expect(page.getByTestId('play-bot-checkers')).toBeVisible();
      await expect(page.getByTestId('play-hotseat-checkers')).toBeVisible();

      // Initial route must NOT fetch any lazy game module chunk
      const initialGameChunks = requestedUrls.filter(
        (u) => u.includes('/assets/checkers-') || u.includes('/assets/fleet-') || u.includes('/assets/race-board-')
      );
      expect(initialGameChunks).toEqual([]);
      expect(externalUrls).toEqual([]);

      // Open checkers -> only checkers chunk loads
      await page.getByTestId('play-hotseat-checkers').click();
      await expect(page.getByTestId('checkers-board')).toBeVisible();
      expect(requestedUrls.some((u) => u.includes('/assets/checkers-') && u.endsWith('.js'))).toBe(true);
      expect(requestedUrls.some((u) => u.includes('/assets/fleet-') && u.endsWith('.js'))).toBe(false);

      // Navigate back and open fleet -> fleet chunk loads on demand
      await page.getByRole('link', { name: 'Catalogue' }).click();
      await page.getByTestId('play-bot-fleet').click();
      await expect(page.locator('[data-game-module="fleet"]')).toBeVisible();
      expect(requestedUrls.some((u) => u.includes('/assets/fleet-') && u.endsWith('.js'))).toBe(true);
      expect(externalUrls).toEqual([]);
    } finally {
      await server.close();
    }
  });

  test('2. Responsive viewports (320/390/768/1440), EN/TR overflow, themes, reduced motion, and axe-core', async ({
    page,
    browserName
  }) => {
    const server = await startStaticServer({
      distDir: DIST_ROOT_HISTORY,
      basePath: '/',
      mode: 'spa-fallback'
    });

    if (browserName === 'chromium') {
      await mkdir(SCREENSHOT_DIR, { recursive: true });
    }

    const cellSizes: Record<string, { width: number; height: number }> = {};

    try {
      for (const vp of VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height });

        for (const locale of ['en', 'tr'] as const) {
          // Set locale via settings
          await page.goto(`${server.baseUrl}settings`, { waitUntil: 'networkidle' });
          await page.getByTestId('locale-select').selectOption(locale);
          await expect(page.locator('html')).toHaveAttribute('lang', locale);

          const screens = [
            { id: 'catalogue', path: '' },
            { id: 'lobby', path: 'room/K7M2' },
            { id: 'game', path: 'play/checkers?mode=hotseat' },
            { id: 'settings', path: 'settings' }
          ];

          for (const scr of screens) {
            await page.goto(`${server.baseUrl}${scr.path}`, { waitUntil: 'networkidle' });
            if (scr.id === 'game') {
              await expect(page.getByTestId('checkers-board')).toBeVisible();
              if (locale === 'en') {
                const box = await page.locator('[data-coord="A3"]').boundingBox();
                const emptyBox = await page.locator('[data-coord="B4"]').boundingBox();
                expect(box).not.toBeNull();
                expect(emptyBox).not.toBeNull();
                expect(Math.abs(box!.width - box!.height)).toBeLessThanOrEqual(1);
                expect(Math.abs(emptyBox!.width - emptyBox!.height)).toBeLessThanOrEqual(1);
                cellSizes[vp.name] = {
                  width: Number(box!.width.toFixed(2)),
                  height: Number(box!.height.toFixed(2))
                };
                if (vp.width >= 390) {
                  expect(box!.width).toBeGreaterThanOrEqual(44);
                  expect(box!.height).toBeGreaterThanOrEqual(44);
                }
              }
            }

            // No horizontal overflow
            const overflow = await page.evaluate(() => ({
              scrollWidth: document.documentElement.scrollWidth,
              innerWidth: window.innerWidth
            }));
            expect(
              overflow.scrollWidth,
              `Horizontal overflow on ${browserName} ${vp.name}px ${locale} ${scr.id}`
            ).toBeLessThanOrEqual(overflow.innerWidth);

            // Capture screenshots in chromium for visual review
            if (browserName === 'chromium' && locale === 'en') {
              await page.screenshot({
                path: resolve(SCREENSHOT_DIR, `${scr.id}-${vp.name}.png`),
                fullPage: true
              });
              if (scr.id === 'game' && (vp.name === '390' || vp.name === '1440')) {
                await page.locator('[data-coord="C3"]').click();
                await page.screenshot({
                  path: resolve(SCREENSHOT_DIR, `game-selected-${vp.name}.png`),
                  fullPage: true
                });
              }
            }
            if (browserName === 'chromium' && locale === 'tr' && vp.name === '320' && scr.id === 'catalogue') {
              await page.screenshot({
                path: resolve(SCREENSHOT_DIR, `catalogue-tr-320.png`),
                fullPage: true
              });
            }
          }
        }
      }

      console.log(`[${browserName}] Measured 8x8 board cell sizes (CSS px):`, JSON.stringify(cellSizes));

      // Verify themes (dark, light, amoled), reduced motion, and axe-core across screens & themes
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${server.baseUrl}settings`, { waitUntil: 'networkidle' });
      await page.getByTestId('locale-select').selectOption('en');

      for (const theme of ['dark', 'light', 'amoled'] as const) {
        await page.goto(`${server.baseUrl}settings`, { waitUntil: 'networkidle' });
        await page.getByTestId('theme-select').selectOption(theme);
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);

        for (const path of ['', 'room/K7M2', 'play/checkers?mode=hotseat', 'settings']) {
          await page.goto(`${server.baseUrl}${path}`, { waitUntil: 'networkidle' });
          if (path.startsWith('play/')) {
            await expect(page.getByTestId('checkers-board')).toBeVisible();
          }
          const axe = await new AxeBuilder({ page }).analyze();
          expect(
            axe.violations,
            `axe violations on ${browserName} theme=${theme} path=/${path}: ${JSON.stringify(axe.violations)}`
          ).toEqual([]);
        }

        if (browserName === 'chromium' && theme === 'light') {
          await page.goto(`${server.baseUrl}play/checkers?mode=hotseat`, { waitUntil: 'networkidle' });
          await page.screenshot({ path: resolve(SCREENSHOT_DIR, 'game-light-1440.png'), fullPage: true });
        }
      }

      // Reduced motion toggle verification
      await page.goto(`${server.baseUrl}settings`, { waitUntil: 'networkidle' });
      await page.getByTestId('reduced-motion-toggle').check();
      await expect(page.locator('html')).toHaveAttribute('data-reduced-motion', 'true');
      const motionDuration = await page.evaluate(() =>
        getComputedStyle(document.documentElement).getPropertyValue('--motion-duration').trim()
      );
      expect(['0ms', '0s']).toContain(motionDuration);
    } finally {
      await server.close();
    }
  });

  test('3. 8x8 board keyboard roving tabindex, touch/tap select-move-cancel, live region, non-color markers, and vanilla baseline', async ({
    page
  }) => {
    const server = await startStaticServer({
      distDir: DIST_ROOT_HISTORY,
      basePath: '/',
      mode: 'spa-fallback'
    });

    try {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`${server.baseUrl}play/checkers?mode=hotseat`, { waitUntil: 'networkidle' });
      await expect(page.getByTestId('checkers-board')).toBeVisible();

      // Roving tabindex invariant: exactly one tabindex=0, 63 tabindex=-1
      await expect(page.locator('[data-testid="checkers-board"] button[tabindex="0"]')).toHaveCount(1);
      await expect(page.locator('[data-testid="checkers-board"] button[tabindex="-1"]')).toHaveCount(63);

      // Non-color piece shape verification (disc vs diamond)
      await expect(page.locator('[data-piece-shape="disc"]')).toHaveCount(12);
      await expect(page.locator('[data-piece-shape="diamond"]')).toHaveCount(12);

      // Keyboard flow: focus A3, select with Enter, verify non-color valid move marker, cancel with Escape
      const a3 = page.locator('[data-coord="A3"]');
      await a3.focus();
      await page.keyboard.press('Enter');
      await expect(a3).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('[data-coord="B4"] [data-marker="valid-move"]')).toBeVisible();
      await expect(page.getByTestId('board-live-region')).toContainText('A3');

      await page.keyboard.press('Escape');
      await expect(a3).toHaveAttribute('aria-pressed', 'false');
      await expect(page.getByTestId('board-live-region')).toContainText('cancelled');

      // Keyboard select + arrow navigate to B4 + move with Space
      await page.keyboard.press('Enter');
      await page.keyboard.press('ArrowUp');
      await page.keyboard.press('ArrowRight');
      const b4 = page.locator('[data-coord="B4"]');
      await expect(b4).toHaveAttribute('tabindex', '0');
      await expect(b4).toBeFocused();
      await page.keyboard.press('Space');

      await expect(b4.locator('[data-piece-shape="disc"]')).toHaveCount(1);
      await expect(a3.locator('[data-piece-shape="disc"]')).toHaveCount(0);
      await expect(page.getByTestId('board-live-region')).toContainText('B4');

      // Tap-to-select, tap-again-to-cancel, tap-button-to-cancel, and tap-to-move for Player 2
      const b6 = page.locator('[data-coord="B6"]');
      await b6.click();
      await expect(b6).toHaveAttribute('aria-pressed', 'true');
      await b6.click();
      await expect(b6).toHaveAttribute('aria-pressed', 'false');

      await b6.click();
      await expect(page.getByTestId('cancel-selection-btn')).toBeEnabled();
      await page.getByTestId('cancel-selection-btn').click();
      await expect(b6).toHaveAttribute('aria-pressed', 'false');

      await b6.click();
      await page.locator('[data-coord="A5"]').click();
      await expect(page.locator('[data-coord="A5"] [data-piece-shape="diamond"]')).toHaveCount(1);
    } finally {
      await server.close();
    }

    // Also verify vanilla framework-free baseline board works and passes axe-core
    const baselineServer = await startStaticServer({
      distDir: DIST_BASELINE,
      basePath: '/',
      mode: 'spa-fallback'
    });
    try {
      await page.goto(baselineServer.baseUrl, { waitUntil: 'networkidle' });
      await expect(page.getByTestId('baseline-board')).toBeVisible();
      await page.locator('[data-coord="A3"]').click();
      await page.locator('[data-coord="B4"]').click();
      await expect(page.getByTestId('baseline-live-region')).toContainText('B4');
      const axe = await new AxeBuilder({ page }).analyze();
      expect(axe.violations).toEqual([]);
    } finally {
      await baselineServer.close();
    }
  });

  test('4. Routing matrix: history vs hash, root vs /masa/, GH Pages 404 vs SPA 200, deep link, refresh, fragment capability strip', async ({
    page
  }) => {
    const scenarios = [
      {
        name: 'root-history on spa-fallback',
        distDir: DIST_ROOT_HISTORY,
        basePath: '/',
        serverMode: 'spa-fallback',
        routingMode: 'history',
        expectedDeepLinkStatus: 200
      },
      {
        name: 'root-history on gh-pages (404.html)',
        distDir: DIST_ROOT_HISTORY,
        basePath: '/',
        serverMode: 'gh-pages',
        routingMode: 'history',
        expectedDeepLinkStatus: 404
      },
      {
        name: 'subpath-history (/masa/) on spa-fallback',
        distDir: DIST_SUBPATH_HISTORY,
        basePath: '/masa/',
        serverMode: 'spa-fallback',
        routingMode: 'history',
        expectedDeepLinkStatus: 200
      },
      {
        name: 'subpath-history (/masa/) on gh-pages (404.html)',
        distDir: DIST_SUBPATH_HISTORY,
        basePath: '/masa/',
        serverMode: 'gh-pages',
        routingMode: 'history',
        expectedDeepLinkStatus: 404
      },
      {
        name: 'root-hash on gh-pages',
        distDir: DIST_ROOT_HASH,
        basePath: '/',
        serverMode: 'gh-pages',
        routingMode: 'hash',
        expectedDeepLinkStatus: 200
      },
      {
        name: 'subpath-hash (/masa/) on gh-pages',
        distDir: DIST_SUBPATH_HASH,
        basePath: '/masa/',
        serverMode: 'gh-pages',
        routingMode: 'hash',
        expectedDeepLinkStatus: 200
      }
    ] as const;

    for (const sc of scenarios) {
      const server = await startStaticServer({
        distDir: sc.distDir,
        basePath: sc.basePath,
        mode: sc.serverMode
      });

      const failedAssets: string[] = [];
      const onResponse = (res: { url: () => string; status: () => number }) => {
        const u = res.url();
        if (
          (u.includes('/assets/') || u.includes('/icons/') || u.includes('manifest.webmanifest')) &&
          res.status() >= 400
        ) {
          failedAssets.push(`${res.status()} ${u}`);
        }
      };
      page.on('response', onResponse);

      try {
        const capToken = 'demo-r03-cap-token-9876';
        const inviteUrl =
          sc.routingMode === 'history'
            ? `${server.baseUrl}room/Z9Q4#cap=${capToken}`
            : `${server.baseUrl}#/room/Z9Q4?cap=${capToken}`;

        const response = await page.goto(inviteUrl, { waitUntil: 'networkidle' });
        expect(response?.status(), sc.name).toBe(sc.expectedDeepLinkStatus);

        // Lobby renders deep-linked room code
        await expect(page.getByTestId('lobby-room-code')).toHaveText('Z9Q4');

        // Capability was read and stripped from address bar
        await expect(page.getByTestId('capability-status')).toHaveAttribute('data-cap-status', 'consumed');
        const currentUrl = page.url();
        expect(currentUrl, `${sc.name} must strip cap from URL`).not.toContain(capToken);
        expect(currentUrl, `${sc.name} must strip cap= from URL`).not.toContain('cap=');

        // Refresh on deep link continues to work
        const reloadRes = await page.reload({ waitUntil: 'networkidle' });
        expect(reloadRes?.status(), `${sc.name} reload status`).toBe(sc.expectedDeepLinkStatus);
        await expect(page.getByTestId('lobby-room-code')).toHaveText('Z9Q4');

        // Navigate to lazy game chunk to verify asset paths resolve cleanly under basePath
        await page.getByTestId('lobby-start-btn').click();
        await expect(page.getByTestId('checkers-board')).toBeVisible();

        expect(failedAssets, `${sc.name} asset failures`).toEqual([]);

        // Also test secondary '#' conflict syntax in hash mode (#/room/Z9Q4#cap=...)
        if (sc.routingMode === 'hash') {
          await page.goto(`${server.baseUrl}#/room/M4P8#cap=${capToken}`, { waitUntil: 'networkidle' });
          await expect(page.getByTestId('lobby-room-code')).toHaveText('M4P8');
          await expect(page.getByTestId('capability-status')).toHaveAttribute('data-cap-status', 'consumed');
          expect(page.url()).not.toContain(capToken);
        }
      } finally {
        page.off('response', onResponse);
        await server.close();
      }
    }
  });

  test('5. Service worker: shell-only cache, API never cached, offline start, no forced reload, on-demand update', async ({
    context,
    page
  }) => {
    const server = await startStaticServer({
      distDir: DIST_ROOT_HISTORY,
      basePath: '/',
      mode: 'spa-fallback'
    });

    try {
      await page.goto(server.baseUrl, { waitUntil: 'networkidle' });

      // Wait for SW registration and activation
      const swReady = await page.evaluate(async () => {
        if (!('serviceWorker' in navigator)) return false;
        const reg = await navigator.serviceWorker.ready;
        // Wait briefly for clients.claim()
        if (!navigator.serviceWorker.controller) {
          await new Promise<void>((resolveWait) => {
            const timer = setTimeout(resolveWait, 2000);
            navigator.serviceWorker.addEventListener(
              'controllerchange',
              () => {
                clearTimeout(timer);
                resolveWait();
              },
              { once: true }
            );
          });
        }
        return Boolean(reg.active);
      });
      expect(swReady).toBe(true);

      // Verify Cache Storage contains ONLY static shell assets (no lazy game chunks)
      const cachedUrlsInitial = await page.evaluate(async () => {
        const names = await caches.keys();
        const out: string[] = [];
        for (const name of names) {
          const cache = await caches.open(name);
          const reqs = await cache.keys();
          for (const req of reqs) {
            out.push(new URL(req.url).pathname);
          }
        }
        return out;
      });
      expect(cachedUrlsInitial.some((p) => p.endsWith('/index.html'))).toBe(true);
      expect(cachedUrlsInitial.some((p) => p.includes('/assets/index-') && p.endsWith('.js'))).toBe(true);
      expect(cachedUrlsInitial.some((p) => p.includes('/assets/checkers-'))).toBe(false);
      expect(cachedUrlsInitial.some((p) => p.includes('/assets/fleet-'))).toBe(false);

      // Call API routes twice and prove responses are fresh AND never cached in Cache Storage
      const api1 = await page.evaluate(async () => (await fetch('/v1/rooms')).json());
      const api2 = await page.evaluate(async () => (await fetch('/v1/rooms')).json());
      const api3 = await page.evaluate(async () => (await fetch('/api/ping')).json());
      expect(api1.seq).toBe(1);
      expect(api2.seq).toBe(2);
      expect(api3.seq).toBe(3);

      const cachedAfterApi = await page.evaluate(async () => {
        const names = await caches.keys();
        const out: string[] = [];
        for (const name of names) {
          const cache = await caches.open(name);
          for (const req of await cache.keys()) {
            out.push(new URL(req.url).pathname);
          }
        }
        return out;
      });
      expect(cachedAfterApi.filter((p) => p.startsWith('/v1/') || p.startsWith('/api/'))).toEqual([]);

      // Offline start test: go offline, reload, shell boots cleanly and API fetch fails (not cached)
      await context.setOffline(true);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('catalogue-grid')).toBeVisible();
      await expect(page.getByTestId('offline-banner')).toBeVisible();

      const offlineApiRejected = await page.evaluate(async () => {
        try {
          await fetch('/v1/rooms');
          return false;
        } catch {
          return true;
        }
      });
      expect(offlineApiRejected).toBe(true);

      // Go back online and test on-demand SW update without forced reload
      await context.setOffline(false);
      await page.evaluate(() => {
        (window as unknown as { __r03SessionMarker?: string }).__r03SessionMarker = 'active-match';
      });

      server.setSwVersion('r03-v2');
      await page.evaluate(async () => {
        const reg = await navigator.serviceWorker.getRegistration();
        await reg?.update();
      });

      await expect(page.getByTestId('sw-update-banner')).toBeVisible({ timeout: 10_000 });

      // Confirm NO forced reload happened
      const markerStillPresent = await page.evaluate(
        () => (window as unknown as { __r03SessionMarker?: string }).__r03SessionMarker === 'active-match'
      );
      expect(markerStillPresent).toBe(true);

      // Now user clicks "Update now" -> reloads cleanly and activates r03-v2 cache
      await Promise.all([
        page.waitForEvent('load'),
        page.getByTestId('sw-apply-update-btn').click()
      ]);

      await expect(page.getByTestId('catalogue-grid')).toBeVisible();
      const cacheNamesAfterUpdate = await page.evaluate(async () => caches.keys());
      expect(cacheNamesAfterUpdate).toContain('party-platform-shell-r03-v2');
    } finally {
      await server.close();
    }
  });
});
