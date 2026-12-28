import { setTimeout as sleep } from "node:timers/promises";
import type { Page } from "playwright";
import {
  code,
  getAnswer,
  getOffer,
  noSignaling,
  openEndpoints,
  play,
  requireOpen,
  snapshot,
  submit,
} from "./browser-flow.ts";
import { launch } from "./engines.ts";
import { serve } from "./server.ts";

function print(value: unknown) {
  console.log(JSON.stringify(value));
}

async function requireError(page: Page, index: number, error: string) {
  await page
    .locator(`#slot-${index} output[data-error="${error}"]`)
    .waitFor({ timeout: 4500 });
  return error;
}

async function expectError(
  page: Page,
  index: number,
  input: string,
  error: string,
) {
  await submit(page, index, input);
  return requireError(page, index, error);
}

const server = await serve();
const browser = await launch({ engine: "chromium", mode: "lab" });
let failed = false;
try {
  const endpoints = await openEndpoints(browser, server.url, false, 3);
  const [{ page: host }, { page: guest }, { page: rival }] = endpoints;
  const checked: string[] = [];
  const stage = "misuse";
  try {
    const [offer, otherOffer] = await getOffer(host, 2);
    const answer = await getAnswer(guest, offer);
    for (const page of [host, guest]) {
      await page.locator("#slot-0 canvas").waitFor({ timeout: 3000 });
    }
    checked.push("qr-rendered");
    const [rivalOffer] = await getOffer(rival, 1);
    checked.push(await expectError(rival, 0, offer, "both-created"));
    checked.push(await expectError(host, 1, answer, "wrong-session"));
    checked.push(
      await expectError(host, 0, answer.slice(0, -1), "truncated-code"),
    );
    checked.push(
      await expectError(
        host,
        0,
        answer.match(/.{1,30}/g)!.join("\r\n "),
        "wrapped-code",
      ),
    );
    await host.locator("#slot-0 button").click();
    await Promise.all([
      host.locator("#link-0").getByText("Connected").waitFor({ timeout: 4000 }),
      requireOpen(guest, 1),
    ]);
    checked.push("wrapped-answer-retry");
    checked.push(await expectError(host, 0, answer, "code-used"));
    await guest.locator("#reset").click();
    await guest.locator("#guest").click();
    checked.push(await expectError(guest, 0, offer, "code-used"));
    await rival.locator("#reset").click();
    await rival.locator("#guest").click();
    checked.push(await expectError(rival, 0, answer, "answer-before-offer"));
    checked.push(await expectError(rival, 0, rivalOffer + "t", "invalid-code"));
    await submit(rival, 0, otherOffer);
    await submit(host, 1, await code(rival, 0));
    const traffic = noSignaling(endpoints);
    print({
      scenario: stage,
      status: traffic.verified ? "PASS" : "FAIL",
      checked,
      traffic,
    });
    failed ||= !traffic.verified;
  } catch {
    print({
      scenario: stage,
      status: "FAIL",
      checked,
      traffic: noSignaling(endpoints),
    });
    failed = true;
  } finally {
    await Promise.all(endpoints.map(({ context }) => context.close()));
  }

  const reload = await openEndpoints(browser, server.url, false, 2);
  const [{ page: hostReload }, { page: guestReload }] = reload;
  let reloaded = false;
  let oldChannelClosed = false;
  let freshGame = false;
  try {
    const [offer] = await getOffer(hostReload, 1);
    await submit(hostReload, 0, await getAnswer(guestReload, offer));
    await play(hostReload, [guestReload]);
    await guestReload.reload();
    reloaded = await guestReload
      .waitForFunction(() => window.r08?.links.length === 0)
      .then(() => true);
    oldChannelClosed = await hostReload
      .waitForFunction(
        () => window.r08?.links[0] && !window.r08.links[0].open,
        undefined,
        { timeout: 4500 },
      )
      .then(
        () => true,
        () => false,
      );
    await hostReload.locator("#reset").click();
    const [freshOffer] = await getOffer(hostReload, 1);
    await submit(hostReload, 0, await getAnswer(guestReload, freshOffer));
    await play(hostReload, [guestReload]);
    freshGame = true;
  } catch {
    freshGame = false;
  } finally {
    const traffic = noSignaling(reload, 3);
    const pass = reloaded && oldChannelClosed && freshGame && traffic.verified;
    print({
      scenario: "guest-reload",
      status: pass ? "PASS" : "FAIL",
      reloaded,
      oldChannelClosed,
      freshGame,
      traffic,
    });
    failed ||= !pass;
    await Promise.all(reload.map(({ context }) => context.close()));
  }

  const offline = await openEndpoints(browser, server.url, false, 2);
  const [{ page: hostOffline }, { page: guestOffline, context }] = offline;
  try {
    const [offer] = await getOffer(hostOffline, 1);
    await submit(hostOffline, 0, await getAnswer(guestOffline, offer));
    await Promise.all([
      requireOpen(hostOffline, 1),
      requireOpen(guestOffline, 1),
    ]);
    await context.setOffline(true);
    await hostOffline.locator("#start").click();
    const reachedDuringOffline = await guestOffline
      .waitForFunction(() => window.r08?.game() === "your-turn", undefined, {
        timeout: 3000,
      })
      .then(
        () => true,
        () => false,
      );
    const during = (await snapshot(guestOffline))[0].ice.at(-1)?.state;
    await sleep(500);
    await context.setOffline(false);
    await guestOffline.locator("#move").click({ timeout: 4000 });
    await hostOffline.waitForFunction(
      () => window.r08?.game() === "finished",
      undefined,
      { timeout: 4500 },
    );
    const traffic = noSignaling(offline);
    const status = !traffic.verified
      ? "FAIL"
      : reachedDuringOffline
        ? "BLOCKED"
        : "PASS";
    print({
      scenario: "browser-offline-toggle",
      status,
      reachedDuringOffline,
      during,
      traffic,
    });
    failed ||= status === "FAIL";
  } catch {
    print({
      scenario: "browser-offline-toggle",
      status: "FAIL",
      traffic: noSignaling(offline),
    });
    failed = true;
  } finally {
    await Promise.all(offline.map(({ context }) => context.close()));
  }
} finally {
  await browser.close();
  server.close();
}
process.exitCode = failed ? 1 : 0;
