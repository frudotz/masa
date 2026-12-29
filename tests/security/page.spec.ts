import { expect, test, type Page, type Request } from '@playwright/test';
import {
  begin,
  enter,
  moveOnce,
  openRoom,
  player,
  startProduct,
  type Product,
} from '../../apps/web/e2e/online';
import { launchOptions } from '../../packages/network/browser/table';

/** R-04 X-01..X-03 in the built page with a room service: policy, foreign requests, invite, names. */
test.skip(({ browserName }) => browserName !== 'chromium', 'Chromium only');
test.use({
  launchOptions: [
    ({ browserName }, use) => use(launchOptions(browserName)),
    { scope: 'worker' },
  ],
});
test.describe.configure({ mode: 'default' });
test.setTimeout(60_000);

let product: Product;
test.beforeAll(async () => {
  product = await startProduct();
});
test.afterAll(() => product?.stop());

test('the built page has no inline script, and its own policy stops foreign code', async ({
  page,
}) => {
  const { site } = product;
  const html = await (await fetch(site)).text();
  const scripts = html.match(/<script[^>]*>[^<]*/g)!;
  expect(scripts.length).toBeGreaterThan(0);
  for (const script of scripts)
    expect(script).toMatch(
      /^<script[^>]* src="\/(assets\/[\w-]+|pwa-start-[0-9a-f]+)\.js"[^>]*>\s*$/,
    );
  expect(html).not.toMatch(/\son\w+=|javascript:|<style|\sstyle=/i);
  // The policy comes before anything that it has to rule.
  const policy = html.indexOf('Content-Security-Policy');
  expect(policy).toBeGreaterThan(0);
  expect(policy).toBeLessThan(html.search(/<script|<link/));

  // Playwright names a refused request too, with the reason why it was never sent.
  const foreign: (string | undefined)[] = [];
  const isForeign = (request: Request) =>
    /foreign\.example/.test(request.url());
  page.on('requestfailed', (request) => {
    if (isForeign(request)) foreign.push(request.failure()?.errorText);
  });
  page.on('requestfinished', (request) => {
    if (isForeign(request)) foreign.push('sent');
  });
  await page.goto(site);
  await expect(page.getByTestId('home-game-checkers')).toBeVisible();
  const blocked = await page.evaluate(async () => {
    const found: string[] = [];
    document.addEventListener('securitypolicyviolation', (event) =>
      found.push(`${event.effectiveDirective} ${event.blockedURI}`),
    );
    const add = (change: (script: HTMLScriptElement) => void) => {
      const script = document.createElement('script');
      change(script);
      document.head.append(script);
    };
    add((script) => (script.textContent = 'globalThis.ran = 1'));
    add((script) => (script.src = 'https://foreign.example/x.js'));
    document.body.insertAdjacentHTML(
      'beforeend',
      '<img src="data:x" onerror="globalThis.ran = 2">',
    );
    add((script) => (script.src = 'data:text/javascript,globalThis.ran=3'));
    await fetch('https://foreign.example/').catch(() => undefined);
    const form = document.createElement('form');
    form.action = 'https://foreign.example/';
    document.body.append(form);
    form.submit();
    // From a timer: the policy does not hold for `eval` directly in a call of the test tool.
    const evalError = await new Promise<string>((resolve) =>
      setTimeout(() => {
        try {
          globalThis['eval']('globalThis.ran = 4');
          resolve('');
        } catch (error) {
          resolve((error as Error).name);
        }
      }, 200),
    );
    return { found, evalError, ran: 'ran' in globalThis };
  });
  expect(blocked.ran).toBe(false);
  expect(blocked.evalError).toBe('EvalError');
  const text = blocked.found.join('\n');
  expect(text).toMatch(/script-src\S* inline/);
  expect(text).toMatch(/script-src\S* https:\/\/foreign\.example/);
  expect(text).toMatch(/script-src\S* data/);
  expect(text).toContain('connect-src https://foreign.example');
  expect(text).toContain('form-action https://foreign.example');
  expect(foreign.filter((reason) => reason !== 'csp')).toEqual([]);
});

/** Everything this page has stored, as text. */
const stored = (page: Page) =>
  page.evaluate(async () => {
    const all: unknown[] = [{ ...localStorage }, { ...sessionStorage }];
    const done = <T>(request: IDBRequest<T>) =>
      new Promise<T>((resolve) => {
        request.onsuccess = () => resolve(request.result);
      });
    for (const { name } of await indexedDB.databases()) {
      const database = await done(indexedDB.open(name!));
      for (const store of database.objectStoreNames)
        all.push(
          name,
          store,
          await done(database.transaction(store).objectStore(store).getAll()),
          await done(
            database.transaction(store).objectStore(store).getAllKeys(),
          ),
        );
      database.close();
    }
    return JSON.stringify(all);
  });

test('an invite is in no address, header, title, log or store, and only our hosts are asked', async ({
  browser,
}) => {
  const { site, service, lab } = product;
  const host = await player(browser);
  const guest = await player(browser);
  const requests: Request[] = [];
  const sockets: string[] = [];
  const texts: string[] = [];
  for (const { page } of [host, guest]) {
    page.on('request', (request) => requests.push(request));
    page.on('websocket', (socket) => {
      sockets.push(socket.url());
      socket.on('framesent', ({ payload }) => texts.push(String(payload)));
    });
  }
  const link = await openRoom(host.page, site);
  const secret = new URL(link).hash.slice(1).split(/[.;]/)[1]!;
  expect(secret).toMatch(/^[\w-]{22}$/);

  await guest.page.goto(link);
  await expect(guest.page.getByTestId('door-form')).toBeVisible();
  expect(await stored(guest.page)).not.toContain(secret);
  const left = await guest.page.evaluate(() =>
    JSON.stringify([
      location.href,
      globalThis.history.state,
      document.referrer,
      document.documentElement.outerHTML,
    ]),
  );
  expect(left).not.toContain(secret);
  await enter(guest.page, '<img src=x onerror=a()>');
  await expect(host.page.getByTestId('room-seats')).toContainText('<img src=x');
  await begin(host.page, guest.page, 'checkers-board');
  await moveOnce([host.page, guest.page]);
  await host.page.getByTestId('table-menu').click();
  await host.page.getByTestId('menu-resign').click();
  await host.page.getByTestId('confirm-yes').click();

  for (const { page, messages, problems } of [host, guest]) {
    await expect(page.getByTestId('screen-result')).toBeVisible();
    // The name of the guest is text on every screen, never an element.
    await expect(page.locator('img[src="x"]')).toHaveCount(0);
    expect(problems).toEqual([]);
    expect(messages.join('\n')).not.toContain(secret);
    expect(await page.title()).not.toContain(secret);
  }
  expect(await host.page.getByTestId('result-title').innerText()).toContain(
    '<img src=x onerror=a()>',
  );
  expect(await stored(guest.page)).not.toContain(secret);

  const allowed = [site, service, service.replace('http', 'ws')];
  const carriers: string[] = [];
  for (const request of requests) {
    expect(allowed).toContain(new URL(request.url()).origin);
    expect(request.url()).not.toContain(secret);
    const headers = await request.allHeaders();
    expect(JSON.stringify(headers)).not.toContain(secret);
    // Fonts name the style sheet that asks for them. No page is ever named.
    expect(headers['referer'] ?? '').toMatch(/^$|\/assets\/[\w-]+\.css$/);
    if (request.url().startsWith(service))
      expect(headers['referer']).toBeUndefined();
    if (request.postData()?.includes(secret))
      carriers.push(new URL(request.url()).pathname);
  }
  expect(carriers).toEqual(['/v1/join']);
  expect(sockets.length).toBeGreaterThan(1);
  for (const url of sockets) {
    expect(allowed).toContain(new URL(url).origin);
    expect(url).toMatch(/\/v1\/socket$/);
  }
  expect(texts.length).toBeGreaterThan(0);
  expect(texts.join('\n')).not.toContain(secret);
  expect(lab.logged.join('\n')).not.toContain(secret);
  await guest.close();
  await host.close();
});
