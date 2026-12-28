import test from "node:test";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { local } from "./local.ts";

async function fixture(t: import("node:test").TestContext, fast = false) {
  const { mf, origin, counts } = await local(
    fast ? { TICKET_MS: 160, LEASE_MS: 450, EMPTY_MS: 700 } : undefined,
  );
  t.after(() => mf.dispose());
  const post = (route = "", data = {}, source = origin) =>
    mf.dispatchFetch(origin + "/rooms" + route, {
      method: "POST",
      headers: { Origin: source },
      body: JSON.stringify(data),
    });
  const issue = async (route = "", data = {}) => {
    const res = await post(route, data);
    assert.equal(res.status, 200);
    return (await res.json()) as {
      code: string;
      id: string;
      invite: string;
      resume: string;
      ticket: string;
    };
  };
  const host = await issue();
  const join = () => issue("/" + host.code + "/join", { invite: host.invite });
  const resume = (s: typeof host) =>
    issue("/" + s.code + "/resume", { resume: s.resume });
  const open = (s: typeof host, source = origin) =>
    mf.dispatchFetch(origin + "/rooms/" + s.code + "/session", {
      headers: {
        Origin: source,
        Upgrade: "websocket",
        "Sec-WebSocket-Protocol": "lab, " + s.ticket,
      },
    });
  const connect = async (s: typeof host) => {
    const ws = (await open(s)).webSocket;
    assert.ok(ws);
    const messages: {
      kind: string;
      reason: string;
      from: string;
      epoch: number;
      host: string;
      online: string[];
    }[] = [];
    ws.addEventListener("message", (e) =>
      messages.push(JSON.parse(String(e.data))),
    );
    ws.accept();
    async function take(kind: string) {
      for (let i = 0; i < 200; i++) {
        const index = messages.findIndex((m) => m.kind === kind);
        if (index !== -1) return messages.splice(index, 1)[0];
        await sleep(10);
      }
      throw Error("missing " + kind);
    }
    await take("ROSTER");
    return {
      ws,
      take,
      send: (kind: string, extra = {}) =>
        ws.send(JSON.stringify({ kind, epoch: 1, ...extra })),
    };
  };
  return { post, issue, host, join, resume, connect, open, counts, mf };
}
test("Origin, invite, one-time upgrade, rotation and room capacity", async (t) => {
  const { post, host, join, resume, connect, open } = await fixture(t);
  assert.equal((await post("", {}, "https://invalid.example")).status, 403);
  assert.equal((await post("/" + host.code + "/join")).status, 403);
  assert.equal((await open(host, "https://invalid.example")).status, 403);
  await connect(host);
  assert.equal((await open(host)).status, 403);
  await resume(host);
  assert.equal(
    (await post("/" + host.code + "/resume", { resume: host.resume })).status,
    403,
  );
  await Promise.all([join(), join(), join()]);
  assert.equal(
    (await post("/" + host.code + "/join", { invite: host.invite })).status,
    403,
  );
});
test("evict with socket hibernation, recover both attachments and persisted authority", async (t) => {
  const { host, connect, join, counts, mf, issue } = await fixture(t);
  const h = await connect(host),
    guest = await join(),
    g = await connect(guest);
  await h.take("ROSTER");
  await mf.unsafeEvictDurableObject("lab", "Room", {
    name: host.code,
    webSockets: "hibernate",
  });
  g.send("READY", { to: host.id, payload: null });
  assert.ok((await h.take("READY")).from === guest.id);
  await sleep(100);
  assert.equal(counts.boots, 2);
  assert.equal(counts.restored, 2);
  assert.ok(counts.rowsRead > 0);
  const other = await issue();
  await connect(other);
  for (const [extra, reason] of [
    [{ to: other.id }, "route"],
    [{ from: host.id }, "format"],
    [{ epoch: 0 }, "epoch"],
    [{ payload: {} }, "format"],
  ] as const) {
    g.send("OFFER", { to: host.id, ...extra });
    assert.equal((await g.take("REJECT")).reason, reason);
  }
  g.send("ACTION", { to: host.id });
  assert.equal((await g.take("REJECT")).reason, "kind");
  g.ws.send("x".repeat(16385));
  assert.equal((await g.take("REJECT")).reason, "size");
  g.send("CLAIM");
  assert.equal((await g.take("REJECT")).reason, "online");
});
test("two claims, exactly one transfer, stale signals fenced even after eviction", async (t) => {
  const { host, connect, join, mf } = await fixture(t);
  const first = await join(),
    second = await join();
  const h = await connect(host),
    a = await connect(first),
    b = await connect(second);
  await a.take("ROSTER");
  h.ws.close();
  await b.take("ROSTER");
  a.send("CLAIM");
  b.send("CLAIM");
  const x = await a.take("TRANSFER"),
    y = await b.take("TRANSFER");
  assert.equal(x.epoch, 2);
  assert.ok(x.host === y.host);
  const loser = x.host === first.id ? b : a;
  assert.equal((await loser.take("REJECT")).reason, "epoch");
  await mf.unsafeEvictDurableObject("lab", "Room", {
    name: host.code,
    webSockets: "hibernate",
  });
  a.send("CLAIM");
  assert.equal((await a.take("REJECT")).reason, "epoch");
});
test("ticket and seat expiry, empty-room SQLite deletion via real alarm", async (t) => {
  const { host, open, post, counts } = await fixture(t, true);
  await sleep(220);
  assert.equal((await open(host)).status, 403);
  await sleep(300);
  assert.equal(
    (await post("/" + host.code + "/resume", { resume: host.resume })).status,
    403,
  );
  for (let i = 0; i < 60 && !counts.deleted; i++) await sleep(50);
  assert.equal(counts.deleted, 1);
  assert.ok(counts.alarms > 0);
  assert.equal(
    (await post("/" + host.code + "/join", { invite: host.invite })).status,
    403,
  );
});
