import { build } from "esbuild";
import type { Browser, Page } from "playwright";
import { setTimeout as sleep } from "node:timers/promises";
import { local } from "./local.ts";
import type { Counts } from "../src/metrics.ts";
const script = (
  await build({ entryPoints: ["src/client.ts"], bundle: true, write: false })
).outputFiles[0].text;
const elapsed = (start: number) =>
  Math.round((performance.now() - start) * 10) / 10;
const delta = (now: Counts, before: Counts) => {
  const diff = { ...now };
  for (const k of Object.keys(diff) as (keyof Counts)[]) diff[k] -= before[k];
  return diff;
};
async function summary(page: Page) {
  return page.evaluate(() =>
    [...window.client.links.values()].map((l) => ({
      ...l.gathered,
      state: l.pc.iceConnectionState,
      errors: l.errors,
    })),
  );
}
async function selected(page: Page) {
  return page.evaluate(() =>
    Promise.all([...window.client.links.values()].map((l) => l.stats())),
  );
}
async function open(page: Page, n = 1) {
  return page.evaluate((n) => window.client.waitForOpen(n), n);
}
async function init(page: Page, config: RTCConfiguration) {
  await page.addScriptTag({ content: script });
  await page.evaluate((config) => {
    window.client = new window.Client(config);
  }, config);
}
export async function trial(
  browsers: Browser[],
  ice?: RTCIceServer,
  faults = false,
  minute = false,
) {
  const pages: Page[] = [];
  const lab = await local({
    TICKET_MS: 15000,
    LEASE_MS: 120000,
    EMPTY_MS: 300,
  });
  const config: RTCConfiguration = ice
    ? { iceServers: [ice], iceTransportPolicy: "relay" }
    : { iceServers: [] };
  let stage = "context";
  const data: {
    joinMs?: number[];
    rttMs?: number[];
    paths?: Awaited<ReturnType<typeof selected>>[];
    gathering?: Awaited<ReturnType<typeof summary>>[];
    setup?: Counts;
    lifecycle?: Counts;
    reconnect?: Counts;
    reload?: Counts;
    transfer?: Counts;
    signalMs?: number;
    offlineRttMs?: number;
    reloadMs?: number;
    transferMs?: number;
    winners?: number;
    staleRejected?: boolean;
    bytes?: number;
    actions?: number;
    projectedMinuteBytes?: number;
    minuteBytes?: number;
    minuteMs?: number;
    minuteActions?: number;
    before?: number[];
    after?: number[];
  } = {};
  try {
    await Promise.all(
      browsers.map(async (b, i) => {
        const page = (pages[i] = await b.newPage());
        page.setDefaultTimeout(6500);
        await page.goto(lab.origin);
        await init(page, config);
      }),
    );
    const [host, guest] = pages,
      others = pages.slice(1);
    stage = "create";
    const invite = await host.evaluate(async () => {
      const c = window.client;
      await c.start("create");
      return { code: c.seat.code, invite: c.seat.invite! };
    });
    stage = "join";
    await Promise.all(
      others.map((p) =>
        p.evaluate((input) => window.client.start(input), invite),
      ),
    );
    stage = "open";
    const [, ...times] = await Promise.all([
      open(host, others.length),
      ...others.map((p) => open(p)),
    ]);
    data.joinMs = times;
    stage = "action";
    data.rttMs = await Promise.all(
      others.map((p) => p.evaluate(() => window.client.action())),
    );
    await sleep(100);
    data.gathering = await Promise.all(pages.map(summary));
    data.paths = await Promise.all(pages.map(selected));
    data.setup = { ...lab.counts };
    stage = "selection";
    if (
      data.paths.flat().length !== others.length * 2 ||
      data.paths
        .flat()
        .some(
          (p) =>
            !p.local ||
            (ice
              ? p.local !== "relay" || p.remote !== "relay"
              : p.local === "relay" || p.remote === "relay"),
        )
    )
      throw Error();
    if (ice) {
      stage = "stats";
      const before = (await selected(guest))[0];
      const burst = await guest.evaluate(async () => {
        const rtts = [];
        for (let i = 0; i < 30; i++) rtts.push(await window.client.action());
        return rtts;
      });
      data.rttMs.push(...burst);
      await sleep(140);
      const after = (await selected(guest))[0];
      if (
        [before.sent, before.received, after.sent, after.received].some(
          (x) => x === null,
        )
      )
        throw Error();
      data.bytes = after.sent + after.received - before.sent - before.received;
      data.actions = burst.length;
      if (!data.bytes || data.bytes <= 0) throw Error();
      data.before = [before.sent, before.received];
      data.after = [after.sent, after.received];
      data.projectedMinuteBytes = (data.bytes * 6) / data.actions;
      if (minute) {
        stage = "minute";
        const start = performance.now();
        for (let i = 0; i < 6; i++) {
          await sleep(
            Math.max(0, start + 5000 + i * 10000 - performance.now()),
          );
          await guest.evaluate(() => window.client.action());
        }
        await sleep(Math.max(0, start + 60000 - performance.now()));
        const final = (await selected(guest))[0];
        data.minuteMs = elapsed(start);
        if (final.local !== "relay" || final.remote !== "relay") throw Error();
        data.minuteBytes =
          final.sent + final.received - after.sent - after.received;
        data.minuteActions = 6;
      }
    }
    if (faults) await recover();
    stage = "cleanup";
    await Promise.all(
      pages
        .filter((p) => !p.isClosed())
        .map((p) => p.evaluate(() => window.client.close())),
    );
    for (let i = 0; i < 120 && !lab.counts.deleted; i++) await sleep(25);
    if (lab.counts.deleted !== 1) throw Error();
    data.lifecycle = { ...lab.counts };
    return { status: "PASS", ...data };
  } catch {
    if (!data.gathering)
      data.gathering = await Promise.all(
        pages.map((p) => summary(p).catch(() => [])),
      );
    return { status: "FAIL", stage, ...data };
  } finally {
    await Promise.allSettled(pages.map((p) => p.context().close()));
    await lab.mf.dispose();
  }

  async function recover() {
    const [host, guest, other] = pages;
    stage = "offline";
    let baseline = { ...lab.counts };
    let start = performance.now();
    data.offlineRttMs = await guest.evaluate(async () => {
      const c = window.client;
      c.ws!.close();
      const until = performance.now() + 4000;
      while (c.ws!.readyState !== WebSocket.CLOSED) {
        if (performance.now() > until) throw Error("close");
        await new Promise((r) => setTimeout(r, 5));
      }
      return c.action();
    });
    stage = "reconnect";
    await guest.evaluate(() => window.client.reconnect());
    await guest.evaluate(() => window.client.action());
    data.signalMs = elapsed(start);
    await sleep(60);
    data.reconnect = delta(lab.counts, baseline);
    baseline = { ...lab.counts };
    stage = "reload";
    start = performance.now();
    await guest.reload();
    await init(guest, config);
    await guest.evaluate(() => window.client.start("resume"));
    await open(guest);
    await guest.evaluate(() => window.client.action());
    data.reloadMs = elapsed(start);
    await sleep(100);
    data.reload = delta(lab.counts, baseline);
    if (other) {
      baseline = { ...lab.counts };
      stage = "host-loss";
      start = performance.now();
      await host.context().close();
      const remaining = pages.slice(1);
      await Promise.all(
        remaining.map((p) =>
          p.waitForFunction(
            () => !window.client.online.includes(window.client.host),
            null,
            { polling: 5 },
          ),
        ),
      );
      stage = "claims";
      await Promise.all(
        [guest, other].map((p) => p.evaluate(() => window.client.claim())),
      );
      await Promise.all(
        remaining.map((p) =>
          p.waitForFunction(() => window.client.epoch === 2, null, {
            polling: 5,
          }),
        ),
      );
      const won = await Promise.all(
        remaining.map((p) =>
          p.evaluate(() => window.client.host === window.client.seat.id),
        ),
      );
      data.winners = won.filter(Boolean).length;
      if (data.winners !== 1) throw Error();
      stage = "rebuild";
      await Promise.all(
        remaining.map((p, i) => open(p, won[i] ? remaining.length - 1 : 1)),
      );
      const loser = won[0] ? other : guest;
      await loser.evaluate(() => window.client.action());
      data.transferMs = elapsed(start);
      stage = "epoch";
      await loser.waitForFunction(() => window.client.rejected === 1);
      await loser.evaluate(async () => {
        const c = window.client;
        c.staleClaim();
        await c.links
          .get(c.host)!
          .send(
            JSON.stringify({ kind: "ACTION", epoch: c.epoch - 1, seq: 123 }),
          );
      });
      await loser.waitForFunction(() => window.client.rejected === 2);
      await remaining[won.indexOf(true)].waitForFunction(
        () => window.client.stale === 1,
      );
      data.staleRejected = true;
      await sleep(70);
      data.transfer = delta(lab.counts, baseline);
    }
  }
}
