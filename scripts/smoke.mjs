/* global fetch, navigator, RTCPeerConnection */
// Checks a running site with two browsers: headers, a room, a joined guest and a started match.
// Usage: node scripts/smoke.mjs <site origin>. Costs one room of the day's allowance.
import { chromium } from '@playwright/test';

const site = process.argv[2];
if (!site || new URL(site).origin !== site)
  throw new Error('Usage: node scripts/smoke.mjs https://site.example');

const { headers, status } = await fetch(site);
const expected = {
  'x-frame-options': 'DENY',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
};
if (status !== 200) throw new Error(`The site answers ${status}`);
for (const [name, value] of Object.entries(expected))
  if (headers.get(name) !== value) throw new Error(`Header ${name} is missing`);
console.log('ok   page and headers');

const browser = await chromium.launch();
try {
  const problems = [];
  const open = async () => {
    const context = await browser.newContext({ locale: 'tr-TR' });
    const page = await context.newPage();
    page.on('pageerror', ({ message }) => problems.push(message));
    if (new URL(site).hostname === 'localhost')
      // A rehearsal asks no server outside this computer.
      await page.addInitScript(() => {
        const Real = RTCPeerConnection;
        globalThis.RTCPeerConnection = class extends Real {
          constructor(options) {
            super({ ...options, iceServers: [] });
          }
        };
      });
    await page.addInitScript(() => {
      navigator.clipboard.writeText = async (text) => {
        globalThis.copied = text;
      };
    });
    return page;
  };
  const host = await open();
  const guest = await open();
  await host.goto(site + '/play/checkers');
  await host.getByTestId('invite-name').fill('Deneme 1');
  await host.getByTestId('room-invite').click();
  await host.getByTestId('room-copy-link').click();
  const link = await host.evaluate(() => globalThis.copied);
  console.log('ok   room');
  await guest.goto(link);
  await guest.getByTestId('door-name-input').fill('Deneme 2');
  await guest.getByTestId('door-knock').click();
  await guest.getByTestId('room-ready').click();
  const start = host.getByTestId('room-start');
  await start.click({ trial: true });
  const path = await host
    .getByTestId('connection-state')
    .getAttribute('data-status');
  await start.click();
  for (const page of [host, guest])
    await page.getByTestId('checkers-board').waitFor();
  console.log(`ok   match, connection: ${path}`);
  if (problems.length) throw new Error(problems.join('\n'));
} finally {
  await browser.close();
}
