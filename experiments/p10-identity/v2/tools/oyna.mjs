// Plays several turns in each prototype, by pointer and by keyboard, and reports errors. One browser.
import { chromium } from 'playwright-core';

const root = new URL('../', import.meta.url).href;
const browser = await chromium.launch();
const press = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return false; e.dispatchEvent(new MouseEvent('click', { bubbles: true })); return true; }, sel);
const until = (page, fn, ms = 9000) => page.waitForFunction(fn, null, { timeout: ms });
const open = async (file, phone) => {
  const context = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(4000);
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && page.errors.push(m.text()));
  await page.goto(root + file);
  return page;
};
const mine = () => document.querySelector('#sira')?.textContent.startsWith('Sıra sende') || location.href.includes('mac-sonu');
const over = (page) => page.url().includes('mac-sonu');
const tests = {
  async kizma(page) {
    const clash = await page.evaluate(() => { const seen = new Set(); return pawns.some((l, s) => l.some((p, i) => { if (p < 0) return false; const k = M.kizma.place(s, i, p).join(); if (seen.has(k)) return true; seen.add(k); return false; })); });
    if (clash) throw new Error('two pawns on one cell');
    let n = 0;
    for (; n < 8 && !over(page); n++) {
      await until(page, () => (!document.querySelector('#zar').disabled) || location.href.includes('mac-sonu'));
      if (over(page)) break;
      await page.focus('#zar'); await page.keyboard.press('Enter');
      await page.waitForTimeout(250);
      const pawn = page.locator('.piyon.olur').first();
      if (await pawn.count()) { await pawn.focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(200); }
    }
    return `${n} turns`;
  },
  async amiral(page) {
    let n = 0;
    for (; n < 12 && !over(page); n++) {
      await until(page, () => !document.querySelector('#defter')?.classList.contains('bekle') || location.href.includes('mac-sonu'));
      await page.focus('.kare[tabindex="0"]'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter');
      await page.waitForTimeout(120);
    }
    const s = await page.evaluate(() => [myShots.length, theirShots.length, new Set(myShots.map((x) => x.q)).size]);
    if (s[0] !== s[2] || s[0] < 20) throw new Error('shots ' + s);
    return `${n} shots`;
  },
  async dama(page) {
    let n = 0;
    for (; n < 12 && !over(page); n++) {
      await until(page, mine); if (over(page)) break;
      await page.waitForTimeout(80);
      await page.locator('.tas[role=button]').first().focus(); await page.keyboard.press('Enter');
      await page.locator('.varis').first().focus(); await page.keyboard.press('Enter');
      await page.waitForTimeout(700);
    }
    return `${n} moves`;
  },
  async satranc(page) {
    let n = 0;
    for (; n < 10 && !over(page); n++) {
      await until(page, () => /^(Sıra sende|Mat|Pat)/.test(document.querySelector('#sira')?.textContent)); if (!(await page.locator('.tas[role=button]').count())) break;
      await page.waitForTimeout(80);
      const can = page.locator('.tas[role=button]'); await can.nth(n % (await can.count())).focus(); await page.keyboard.press('Enter');
      await page.locator('.varis').first().focus(); await page.keyboard.press('Enter');
      await page.waitForTimeout(500);
    }
    return `${n} moves`;
  },
  async kart(page) {
    const total = () => page.evaluate(() => hands.flat().length + deck.length + pile.length);
    const before = await total(); let n = 0;
    for (; n < 14 && !over(page); n++) {
      await until(page, () => (typeof turn !== 'undefined' && turn === 0 && !busy) || location.href.includes('mac-sonu')); if (over(page)) break;
      const has = await press(page, '#el .olur');
      if (has) { await press(page, '#el .kalkik'); await press(page, '#renksec:not([hidden]) button'); } else await press(page, '#deste');
      await page.waitForTimeout(100);
    }
    if (!over(page) && (await total()) !== before) throw new Error(`cards ${before} -> ${await total()}`);
    return `${n} turns, ${before} cards`;
  },
  async oda(page) { await page.click('#buyur'); const t = await page.textContent('#baslat'); if (!t.startsWith('4')) throw new Error(t); return t; },
};
const files = { kizma: 'kizma-birader.html', amiral: 'amiral-batti.html', dama: 'dama.html', satranc: 'satranc.html', kart: 'renkli-kartlar.html', oda: 'oda.html' };
const only = process.argv.slice(2);
await Promise.all(Object.entries(tests).filter(([k]) => !only.length || only.includes(k)).flatMap(([k, run]) => [false, true].map(async (phone) => {
  const page = await open(files[k], phone);
  try { const r = await run(page); if (page.errors.length) throw new Error(page.errors.join(' | ')); console.log('ok', k, phone ? 390 : 1280, r); }
  catch (e) { process.exitCode = 1; console.log('FAIL', k, phone ? 390 : 1280, e.message.split('\n')[0]); }
})));
await browser.close();
