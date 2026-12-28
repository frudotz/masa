import test from "node:test";
import assert from "node:assert/strict";
import { capacity, cost, dayOf, initial, reserve } from "../src/budget.ts";
import { local } from "./local.ts";
import { identity, pair, pub } from "../src/crypto.ts";
import { ALL, pack, unpack } from "../src/wire.ts";

test("four independent bounds, exact thresholds, UTC rollover, no carry or rewind", () => {
  assert.equal(
    dayOf(Date.UTC(2026, 11, 29)) - dayOf(Date.UTC(2026, 11, 28, 23, 59, 59)),
    1,
  );
  const l = initial(1);
  assert.deepEqual(capacity("reserve", 0.5), {
    worker: 5000,
    requests: 5000,
    activeMs: 5078125,
    writes: 5000,
  });
  for (const share of [NaN, 0, -1, 1.01])
    assert.equal(reserve(l, "link", 1, share).ok, false);
  assert.equal(reserve(null, "first", 1).ok, false);
  for (const k of Object.keys(l.rooms) as (keyof typeof l.rooms)[]) {
    const v = initial(1);
    v.rooms[k] = NaN;
    assert.equal(reserve(v, "link", 1).ok, false);
    v.rooms[k] = capacity("rooms", 0.5)[k];
    assert.equal(reserve(v, "link", 1).ok, false);
  }
  l.relay.requests = 10500;
  assert.equal(reserve(l, "first", 1).ok, false);
  assert.equal(reserve(l, "renew", 1).ok, true);
  l.relay.requests = 12750;
  assert.equal(reserve(l, "renew", 1).ok, false);
  l.rooms.worker = 21000;
  assert.equal((reserve(l, "code", 1) as { warning: boolean }).warning, true);
  l.rooms.worker = 25500;
  assert.equal(reserve(l, "code", 1).ok, false);
  assert.equal(reserve(l, "link", 1).ok, true);
  l.rooms.worker = 28500;
  assert.equal(reserve(l, "link", 1).ok, false);
  assert.equal(reserve(l, "link", 2).ok, true);
  assert.deepEqual(l, { ...initial(2), rooms: cost.rooms });
  assert.equal(reserve(l, "link", 1).ok, false);
});
test("missing ledger and lease service failure fail closed", async (t) => {
  const l = await local({ FAIL_START: true }, "", false);
  t.after(() => l.mf.dispose());
  assert.equal((await l.budget("link")).ok, false);
  await l.post("/lab/init");
  const r = await l.room(2);
  const [h, g] = r.seats;
  g.ws.send(await g.send(0, new Uint8Array(1)));
  for (const s of [h, g])
    assert.equal((await s.control()).reason, "budget unknown");
  assert.equal((await r.inspect()).shared.left, 0);
});
test("100 concurrent admissions and 100 lease requests serialize at small share, survive eviction", async (t) => {
  const l = await local({ ACCOUNT_SHARE: 0.05 });
  t.after(() => l.mf.dispose());
  for (const [kind, pool] of [
    ["link", "rooms"],
    ["renew", "relay"],
  ] as const) {
    const before = await l.stats();
    const ok = (
      await Promise.all(Array.from({ length: 100 }, () => l.budget(kind)))
    ).filter((r) => r.ok).length;
    const after = await l.stats();
    assert.ok(ok > 0 && ok < 100);
    assert.equal(after.rows.written - before.rows.written, ok);
    for (const k of Object.keys(cost[pool]) as (keyof typeof cost.rooms)[]) {
      assert.equal(after.ledger[pool][k], ok * cost[pool][k]);
      assert.ok(after.ledger[pool][k] <= capacity(pool, 0.05)[k]);
    }
    t.diagnostic(kind + " accepted " + ok + "/100");
    await l.mf.unsafeEvictDurableObject("lab", "Budget", { name: "account" });
    assert.equal((await l.budget(kind)).ok, false);
  }
  await l.post("/lab/next");
  assert.equal((await l.budget("link")).ok, true);
  assert.deepEqual((await l.stats()).ledger.rooms, cost.rooms);
});
test("seat key contexts, counter uniqueness and broadcast flag authentication", async () => {
  const [a, b] = await Promise.all([identity(), identity()]);
  const tx = await pair("room", 1, 0, 1, a, await pub(b));
  const records = await Promise.all(
    Array.from({ length: 100 }, () => tx.seal(new Uint8Array(1), false)),
  );
  assert.equal(
    new Set(records.map((r) => new DataView(r.buffer).getBigUint64(4))).size,
    100,
  );
  for (const [room, epoch, from, to] of [
    ["other", 1, 1, 0],
    ["room", 2, 1, 0],
    ["room", 1, 0, 1],
    ["room", 1, 2, 0],
  ] as const) {
    const wrong = await pair(room, epoch, from, to, b, await pub(a));
    await assert.rejects(wrong.open(records[0], false));
  }
  const rx = await pair("room", 1, 1, 0, b, await pub(a));
  await assert.rejects(rx.open(records[0], true));
  records[0][20] ^= 1;
  await assert.rejects(rx.open(records[0], false));
});
test("canary absent from DO inputs, outputs, attachment and SQLite snapshots, and captured runtime logs", async (t) => {
  const card = "hidden-card-" + crypto.randomUUID();
  const l = await local({}, card);
  t.after(() => l.mf.dispose());
  const r = await l.room(4);
  const [host, ...guests] = r.seats;
  const plain = new TextEncoder().encode(card);
  for (const to of [1, ALL]) {
    const raw = await host.send(to, plain);
    assert.ok(!Buffer.from(raw).includes(card));
    host.ws.send(raw);
    for (const g of guests.slice(0, to === 1 ? 1 : 3)) {
      const out = await g.binary();
      assert.ok(!Buffer.from(out).includes(card));
      assert.ok(Buffer.from(await g.receive(out)).equals(plain));
    }
    const input = Buffer.from((await r.inspect()).metrics.trace!);
    assert.ok(input.equals(raw) && !input.includes(card));
  }
  for (const state of [await r.inspect(), await l.stats()])
    assert.ok(!JSON.stringify(state).includes(card));
  assert.ok(l.logs.seen > 0 && !l.logs.hit);
  assert.ok(
    !/\b(decrypt|console\.)/.test(
      await (
        await import("node:fs/promises")
      ).readFile("src/worker.ts", "utf8"),
    ),
  );
});
test("one-shot membership, same socket signaling, size, direction, stamp, epoch and off switch", async (t) => {
  const l = await local();
  t.after(() => l.mf.dispose());
  const r = await l.room(3);
  const [h, g] = r.seats;
  assert.equal((await r.connect(0)).status, 403);
  g.ws.send(JSON.stringify({ kind: "READY", epoch: 1, to: 0 }));
  assert.equal((await h.control()).from, 1);
  const frame = await g.send(0, new Uint8Array(4060));
  assert.equal(frame.length, 4096);
  g.ws.send(frame);
  assert.equal(unpack(await h.binary()).from, 1);
  const record = unpack(frame.buffer).records[0];
  const spoof = frame.slice();
  spoof[4] = 0;
  for (const [raw, reason] of [
    [pack(1, 2, [record]), "route"],
    [pack(1, ALL, [record]), "route"],
    [pack(0, 0, [record]), "epoch"],
    [new Uint8Array(4097), "size"],
    [spoof, "route"],
    [new Uint8Array(7), "format"],
  ] as const) {
    g.ws.send(raw);
    assert.equal((await g.control()).reason, reason);
  }
  h.ws.send(pack(1, ALL, [record]));
  assert.equal((await h.control()).reason, "route");
  const off = await local({ RELAY: false });
  t.after(() => off.mf.dispose());
  const disabled = await off.room(2);
  disabled.seats[1].ws.send(frame);
  assert.equal((await disabled.seats[1].control()).reason, "relay disabled");
  assert.equal((await off.stats()).ledger.relay.requests, 0);
});
test(
  "socket and room windows survive eviction",
  { timeout: 10000 },
  async (t) => {
    // Freeze only the window for a deterministic boundary across eviction.
    for (const socket of [true, false]) {
      const l = await local({
        SOCKET_LIMIT: socket ? 1 : 10,
        ROOM_LIMIT: socket ? 10 : 1,
        FIX_WINDOW: true,
      });
      t.after(() => l.mf.dispose());
      const r = await l.room(3);
      const [h, g, x] = r.seats;
      g.ws.send(await g.send(0, new Uint8Array(1)));
      await h.binary();
      await r.evict();
      const s = socket ? g : x;
      s.ws.send(await s.send(0, new Uint8Array(1)));
      assert.equal(await s.closed, socket ? "socket rate" : "room rate");
    }
  },
);
test("600 deliveries at final lease, refusal pauses all, no double charge or old credit tomorrow", async (t) => {
  const lab = await local({
    ACCOUNT_SHARE: 0.002,
    SOCKET_LIMIT: 1000,
    ROOM_LIMIT: 1000,
  });
  t.after(() => lab.mf.dispose());
  const room = await lab.room(2);
  const [h, g] = room.seats;
  const send = async () => g.ws.send(await g.send(0, new Uint8Array(1)));
  for (let i = 0; i < 600; i++) await send();
  for (let i = 0; i < 600; i++) await h.binary();
  assert.equal((await room.inspect()).shared.left, 0);
  await send();
  for (const s of [h, g])
    assert.equal((await s.control()).reason, "daily quota");
  await room.evict();
  await send();
  assert.equal((await g.control()).reason, "daily quota");
  assert.deepEqual((await lab.stats()).ledger.relay, cost.relay);
  await lab.post("/lab/next");
  await room.advance(86400000);
  await send();
  await h.binary();
  assert.equal((await room.inspect()).shared.left, 599);
  await lab.post("/lab/next");
  await room.advance(86400000);
  await send();
  await h.binary();
  assert.equal((await room.inspect()).shared.left, 599);
});
