// Renders screens and checks them: overflow, console errors, external requests. One browser.
// Usage: npm run shots -- [screen ...]
import { chromium } from 'playwright-core';

const root = new URL('../', import.meta.url).href;
const click = (sel, position) => async (p) => { await p.locator(sel).first().click({ timeout: 5000, position }); };
const screens = {
  masa: ['index.html'],
  oda: ['oda.html'],
  'kizma-birader': ['kizma-birader.html', async (p) => { await click('#zar')(p); await p.waitForSelector('.piyon.olur'); }],
  'amiral-batti': ['amiral-batti.html'],
  dama: ['dama.html', click('.tas[role=button]')],
  satranc: ['satranc.html', click('.tas[data-q="21"]')],
  'renkli-kartlar': ['renkli-kartlar.html', click('#el button.olur:nth-child(3)', { x: 22, y: 50 })],
  'mac-sonu': ['mac-sonu.html'],
  menu: ['dama.html', click('.menuac')],
};
const only = process.argv.slice(2);
const browser = await chromium.launch();
let bad = 0;
await Promise.all(
  Object.entries(screens)
    .filter(([k]) => !only.length || only.includes(k))
    .flatMap(([name, [file, act]]) =>
      [[1280, 800], [390, 844]].map(async ([w, h]) => {
        const phone = w === 390;
        const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: phone ? 2 : 1, isMobile: phone, hasTouch: phone, locale: 'tr-TR' });
        const issues = [];
        page.on('console', (m) => m.type() === 'error' && issues.push('console: ' + m.text()));
        page.on('pageerror', (e) => issues.push('error: ' + e.message));
        page.on('request', (r) => /^https?:/.test(r.url()) && issues.push('request: ' + r.url()));
        try {
          await page.goto(root + file);
          await page.evaluate(() => document.fonts.ready);
          await page.waitForTimeout(300);
          if (act) { await act(page); await page.mouse.move(2, h - 2); await page.waitForTimeout(500); }
          const found = await page.evaluate(() => {
            const out = [];
            const d = document.documentElement;
            if (d.scrollWidth > innerWidth) out.push(`overflow-x ${d.scrollWidth}`);
            for (const e of document.querySelectorAll('p,h1,h2,li,a,button,span,label,input,strong')) {
              if (e.closest('.gizli,dialog:not([open])') || !e.offsetParent) continue;
              const r = e.getBoundingClientRect();
              if (!r.width || getComputedStyle(e).visibility === 'hidden') continue;
              if (!e.closest('.esya') && !e.closest('#el') && (r.left < -1 || r.right > innerWidth + 1)) out.push(`cut ${e.tagName} "${e.textContent.trim().slice(0, 24)}" ${Math.round(r.left)}..${Math.round(r.right)}`);
              if (e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflow !== 'visible') out.push(`clipped ${e.tagName} "${e.textContent.trim().slice(0, 24)}"`);
              if (e.matches('a,button,input') && !e.closest('label') && (r.height < 43 || r.width < 43)) out.push(`small target ${e.tagName} "${e.textContent.trim().slice(0, 24)}" ${Math.round(r.width)}x${Math.round(r.height)}`);
            }
            return out;
          });
          issues.push(...found);
          await page.screenshot({ path: new URL(`../shots/${name}-${w}.png`, import.meta.url).pathname });
        } catch (e) { issues.push('failed: ' + e.message.split('\n')[0]); }
        if (issues.length) bad++;
        console.log(issues.length ? 'ISSUES' : 'ok', name, w, issues.join(' | '));
        await page.close();
      }),
    ),
);
await browser.close();
process.exitCode = bad ? 1 : 0;
