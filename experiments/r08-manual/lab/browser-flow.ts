import { setTimeout as sleep } from "node:timers/promises";
import { performance } from "node:perf_hooks";
import type { Browser, BrowserContext, Page } from "playwright";

type Endpoint = {
  context: BrowserContext;
  page: Page;
  traffic: {
    documents: number;
    scripts: number;
    other: number;
    websockets: number;
    pageErrors: number;
  };
};

class TrialError extends Error {}
const WAIT = 6500;

async function endpoint(
  browser: Browser,
  url: string,
  stun: boolean,
): Promise<Endpoint> {
  const context = await browser.newContext({ acceptDownloads: false });
  const traffic = {
    documents: 0,
    scripts: 0,
    other: 0,
    websockets: 0,
    pageErrors: 0,
  };
  context.on("request", (request) => {
    const target = new URL(request.url());
    if (request.method() === "GET" && target.origin === url) {
      if (
        target.pathname === "/" &&
        target.search === "?lab" &&
        request.resourceType() === "document"
      ) {
        traffic.documents++;
        return;
      }
      if (
        target.pathname === "/page.js" &&
        target.search === "" &&
        request.resourceType() === "script"
      ) {
        traffic.scripts++;
        return;
      }
    }
    traffic.other++;
  });
  const page = await context.newPage();
  page.on("websocket", () => traffic.websockets++);
  page.on("pageerror", () => traffic.pageErrors++);
  try {
    await page.goto(url + "/?lab", { timeout: 15000 });
    await page.waitForFunction(() => !!window.r08, undefined, {
      timeout: 5000,
    });
    if (stun) await page.locator("#stun").check();
    return { page, context, traffic };
  } catch {
    await context.close();
    throw new TrialError("page-load");
  }
}

export async function openEndpoints(
  browser: Browser,
  url: string,
  stun: boolean,
  count: number,
) {
  const calls = await Promise.allSettled(
    Array.from({ length: count }, () => endpoint(browser, url, stun)),
  );
  const pages = calls.flatMap((call) =>
    call.status === "fulfilled" ? [call.value] : [],
  );
  if (pages.length === count) return pages;
  await Promise.all(pages.map(({ context }) => context.close()));
  throw new TrialError("page-load");
}

const slot = (page: Page, index: number) => page.locator(`#slot-${index}`);
export async function code(page: Page, index: number) {
  const selector = `#slot-${index}`;
  try {
    const state = await page.waitForFunction(
      (selector) => {
        const container = document.querySelector(selector);
        const failure =
          container?.querySelector<HTMLOutputElement>("output")?.dataset.error;
        if (failure) return failure;
        return container?.querySelector<HTMLTextAreaElement>("[data-output]")
          ?.value
          ? "ready"
          : false;
      },
      selector,
      { timeout: 14500 },
    );
    const stage = await state.jsonValue();
    if (stage !== "ready") throw new TrialError(stage || "code-timeout");
    return await slot(page, index).locator("[data-output]").inputValue();
  } catch (failure) {
    if (failure instanceof TrialError) throw failure;
    throw new TrialError("code-timeout");
  }
}

export async function submit(page: Page, index: number, text: string) {
  const section = slot(page, index);
  await section.locator("[data-input]").fill(text, { timeout: 2000 });
  await section.locator("button").click({ timeout: 2000 });
}

export async function getOffer(host: Page, guests: number) {
  await host.locator("#guests").selectOption(String(guests));
  await host.locator("#host").click();
  return Promise.all(
    Array.from({ length: guests }, (_, index) => code(host, index)),
  );
}

export async function getAnswer(guest: Page, offer: string) {
  await guest.locator("#guest").click({ timeout: 4000 });
  await submit(guest, 0, offer);
  return code(guest, 0);
}

export async function snapshot(page: Page) {
  return page.evaluate(
    () =>
      window.r08?.links.map(
        ({ localCandidates, gatheredCount, codeAt, applyAt, ice, open }) => ({
          localCandidates,
          gatheredCount,
          codeAt,
          applyAt,
          ice,
          open,
        }),
      ) ?? [],
  );
}

export async function requireOpen(page: Page, count: number) {
  await page.waitForFunction(
    (count) =>
      window.r08?.links.length === count &&
      window.r08.links.every((link) => link.open),
    count,
    { timeout: WAIT },
  );
}

export async function play(host: Page, guests: Page[]) {
  try {
    await Promise.all([
      requireOpen(host, guests.length),
      ...guests.map((guest) => requireOpen(guest, 1)),
    ]);
  } catch {
    throw new TrialError("channel-timeout");
  }
  try {
    await host.locator("#start").click({ timeout: 2500 });
    for (const guest of guests)
      await guest.locator("#move").click({ timeout: 2500 });
    await Promise.all(
      [host, ...guests].map((page) =>
        page.waitForFunction(
          () => window.r08?.game() === "finished",
          undefined,
          { timeout: 2500 },
        ),
      ),
    );
  } catch {
    throw new TrialError("turn-exchange");
  }
}

export function noSignaling(endpoints: Endpoint[], loads = endpoints.length) {
  const aggregate = endpoints.reduce(
    (counts, { traffic }) => ({
      documents: counts.documents + traffic.documents,
      scripts: counts.scripts + traffic.scripts,
      other: counts.other + traffic.other,
      websockets: counts.websockets + traffic.websockets,
      pageErrors: counts.pageErrors + traffic.pageErrors,
    }),
    { documents: 0, scripts: 0, other: 0, websockets: 0, pageErrors: 0 },
  );
  const verified =
    aggregate.documents === loads &&
    aggregate.scripts === loads &&
    aggregate.other === 0 &&
    aggregate.websockets === 0 &&
    aggregate.pageErrors === 0;
  return { ...aggregate, verified };
}

export async function trial(
  browser: Browser,
  url: string,
  stun: boolean,
  guests: number,
  wait: number,
) {
  const started = performance.now();
  let endpoints: Endpoint[] = [];
  let phase = "page-load";
  try {
    endpoints = await openEndpoints(browser, url, stun, guests + 1);
    const [{ page: host }, ...others] = endpoints;
    phase = "offer";
    const offers = await getOffer(host, guests);
    phase = "answer";
    const answers = await Promise.all(
      others.map(({ page }, index) => getAnswer(page, offers[index])),
    );
    const before = (await snapshot(others[0].page))[0];
    const delay = wait * 1000 - (Date.now() - before.codeAt);
    if (delay > 0) await sleep(delay);
    phase = "apply";
    const guestBefore = (await snapshot(others[0].page))[0];
    for (const [index, answer] of answers.entries()) {
      await submit(host, index, answer);
      const applied = await host.waitForFunction(
        (index) => {
          const error = document.querySelector<HTMLOutputElement>(
            `#slot-${index} output`,
          )?.dataset.error;
          const link = window.r08?.links[index];
          return (
            error ??
            (link?.applyAt && link.peer.signalingState === "stable"
              ? "ok"
              : false)
          );
        },
        index,
        { timeout: 3500 },
      );
      if ((await applied.jsonValue()) !== "ok")
        throw new TrialError("answer-rejected");
    }
    phase = "game";
    const outcome = await play(
      host,
      others.map(({ page }) => page),
    ).then(
      () => "ok",
      (failure: TrialError) => failure.message,
    );
    const [hostFinal, ...guestFinal] = await Promise.all(
      endpoints.map(({ page }) => snapshot(page)),
    );
    const traffic = noSignaling(endpoints);
    return {
      status: outcome === "ok" && traffic.verified ? "PASS" : "FAIL",
      outcome,
      traffic,
      actualSeconds: (hostFinal[0].applyAt - before.codeAt) / 1000,
      offerLengths: offers.map((offer) => offer.length),
      answerLengths: answers.map((answer) => answer.length),
      candidates: [hostFinal, ...guestFinal].map((links) =>
        links.map((link) => link.localCandidates),
      ),
      guestBefore: guestBefore.ice.at(-1)?.state,
      guestFailedBefore: guestBefore.ice.some(
        ({ state }) => state === "failed",
      ),
      guestFailedEver: guestFinal[0][0].ice.some(
        ({ state }) => state === "failed",
      ),
      guestState: guestFinal[0][0].ice.at(-1)?.state,
      guestSecondsToFirstFailure: guestFinal[0][0].ice.some(
        ({ state }) => state === "failed",
      )
        ? (guestFinal[0][0].ice.find(({ state }) => state === "failed")!.at -
            before.codeAt) /
          1000
        : null,
      elapsedSeconds: Math.round((performance.now() - started) / 100) / 10,
    };
  } catch (error) {
    return {
      status: "FAIL",
      phase,
      outcome: error instanceof TrialError ? error.message : "automation-error",
      traffic: noSignaling(endpoints, guests + 1),
      candidates: await Promise.all(
        endpoints.map(async ({ page }) =>
          (await snapshot(page).catch(() => [])).map((link) => ({
            count: link.gatheredCount,
            types: link.localCandidates,
          })),
        ),
      ),
    };
  } finally {
    await Promise.all(endpoints.map(({ context }) => context.close()));
  }
}
