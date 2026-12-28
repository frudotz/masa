import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { startStaticServer } from './static-server.mjs';

const DIST_ROOT_HISTORY = resolve(import.meta.dirname, '../dist/root-history');
const DIST_BASELINE = resolve(import.meta.dirname, '../dist/baseline');
const OUT_JSON = resolve(import.meta.dirname, '../tmp/perf-report.json');

const LCP_RUNS = 12;
const INTERACTION_RUNS = 15;

// Documented lab throttling profile (equivalent to mid-tier mobile Slow 4G / Fast 3G)
const PROFILE = {
  cpuSlowdownMultiplier: 4,
  network: {
    offline: false,
    latencyMs: 150,
    downloadBytesPerSec: Math.floor((1.6 * 1024 * 1024) / 8), // 1.6 Mbps
    uploadBytesPerSec: Math.floor((750 * 1024) / 8), // 750 Kbps
    connectionType: 'cellular4g'
  },
  viewport: { width: 390, height: 844 }
};

function stats(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const percentile = (p) => {
    const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
    return Number(sorted[idx].toFixed(2));
  };
  return {
    n: sorted.length,
    min: Number(sorted[0].toFixed(2)),
    p50: percentile(50),
    p95: percentile(95),
    max: Number(sorted[sorted.length - 1].toFixed(2)),
    mean: Number((sum / sorted.length).toFixed(2))
  };
}

async function measureLcp(browser, url, readySelector, runs) {
  const samples = [];
  for (let i = 0; i < runs; i += 1) {
    const context = await browser.newContext({
      viewport: PROFILE.viewport,
      serviceWorkers: 'block' // Measure cold first-visit network LCP
    });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Network.emulateNetworkConditions', {
      offline: PROFILE.network.offline,
      latency: PROFILE.network.latencyMs,
      downloadThroughput: PROFILE.network.downloadBytesPerSec,
      uploadThroughput: PROFILE.network.uploadBytesPerSec,
      connectionType: PROFILE.network.connectionType
    });
    await cdp.send('Emulation.setCPUThrottlingRate', {
      rate: PROFILE.cpuSlowdownMultiplier
    });

    await page.addInitScript(() => {
      window.__lcpValue = null;
      new PerformanceObserver((list) => {
        const entries = list.getEntries();
        const last = entries[entries.length - 1];
        if (last) {
          window.__lcpValue = last.startTime;
        }
      }).observe({ type: 'largest-contentful-paint', buffered: true });
    });

    await page.goto(url, { waitUntil: 'load' });
    await page.waitForSelector(readySelector, { state: 'visible' });
    // Wait two animation frames so LCP entry is finalized
    const lcp = await page.evaluate(
      () =>
        new Promise((resolveLcp) => {
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              resolveLcp(window.__lcpValue);
            });
          });
        })
    );

    if (typeof lcp === 'number' && Number.isFinite(lcp)) {
      samples.push(lcp);
    }
    await context.close();
  }
  return stats(samples);
}

async function measureInteractionLatency(browser, url, boardSelector, runs) {
  const context = await browser.newContext({
    viewport: PROFILE.viewport,
    serviceWorkers: 'block'
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', {
    rate: PROFILE.cpuSlowdownMultiplier
  });

  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForSelector(boardSelector, { state: 'visible' });

  // Measure real trusted click interactions (Playwright CDP input) with 4x CPU throttling:
  // Captures both browser Event Timing API duration (INP primitive) and click-to-paint latency (rAF->rAF).
  await page.evaluate(() => {
    window.__eventTimings = [];
    window.__paintLatencies = [];
    const obs = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.name === 'click') {
          window.__eventTimings.push(entry.duration);
        }
      }
    });
    obs.observe({ type: 'event', durationThreshold: 0 });
    document.addEventListener(
      'pointerdown',
      () => {
        const start = performance.now();
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            window.__paintLatencies.push(performance.now() - start);
          });
        });
      },
      true
    );
  });

  for (let i = 0; i < runs; i += 1) {
    const coord = i % 2 === 0 ? 'A3' : 'C3';
    await page.locator(`[data-coord="${coord}"]`).click();
    await page.waitForTimeout(40);
  }

  const { paintLatencies, eventTimingDurations } = await page.evaluate(() => ({
    paintLatencies: window.__paintLatencies,
    eventTimingDurations: window.__eventTimings
  }));

  await context.close();
  return {
    clickToPaintMs: stats(paintLatencies),
    eventTimingMs: eventTimingDurations.length > 0 ? stats(eventTimingDurations) : null
  };
}

const svelteServer = await startStaticServer({
  distDir: DIST_ROOT_HISTORY,
  basePath: '/',
  mode: 'spa-fallback'
});
const baselineServer = await startStaticServer({
  distDir: DIST_BASELINE,
  basePath: '/',
  mode: 'spa-fallback'
});

const browser = await chromium.launch({ headless: true });

try {
  const svelteCatalogueLcp = await measureLcp(
    browser,
    svelteServer.baseUrl,
    '[data-testid="catalogue-grid"]',
    LCP_RUNS
  );
  const svelteBoardLcp = await measureLcp(
    browser,
    `${svelteServer.baseUrl}play/checkers?mode=hotseat`,
    '[data-testid="checkers-board"]',
    LCP_RUNS
  );
  const baselineBoardLcp = await measureLcp(
    browser,
    baselineServer.baseUrl,
    '[data-testid="baseline-board"]',
    LCP_RUNS
  );

  const svelteInteraction = await measureInteractionLatency(
    browser,
    `${svelteServer.baseUrl}play/checkers?mode=hotseat`,
    '[data-testid="checkers-board"]',
    INTERACTION_RUNS
  );
  const baselineInteraction = await measureInteractionLatency(
    browser,
    baselineServer.baseUrl,
    '[data-testid="baseline-board"]',
    INTERACTION_RUNS
  );

  const result = {
    measuredAt: new Date().toISOString(),
    environment: {
      browser: `Chromium ${browser.version()} (Playwright headless)`,
      platform: `${process.platform} ${process.arch}`,
      node: process.version
    },
    profile: PROFILE,
    lcpMs: {
      svelteCatalogue: svelteCatalogueLcp,
      svelteCheckersBoard: svelteBoardLcp,
      vanillaBaselineBoard: baselineBoardLcp
    },
    interactionLatencyMs: {
      svelteCheckersBoard: svelteInteraction,
      vanillaBaselineBoard: baselineInteraction
    }
  };

  await mkdir(resolve(import.meta.dirname, '../tmp'), { recursive: true });
  await writeFile(OUT_JSON, JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
} finally {
  await browser.close();
  await svelteServer.close();
  await baselineServer.close();
}
