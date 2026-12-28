import { local } from "./local.ts";
import { moves, summary } from "./moves.ts";
import { writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { pack, ALL } from "../src/wire.ts";
import { release } from "node:os";

const environment = {
  os: process.platform,
  release: release(),
  arch: process.arch,
  node: process.version,
  date: new Date().toISOString(),
  miniflare: "5.20261217.1",
  workerd: "1.20261217.1",
};
const record = (name: string, data: object) =>
  writeFile(
    "results/" + name + ".json",
    JSON.stringify({ environment, ...data }) + "\n",
  );
const fast = { SOCKET_LIMIT: 10000, ROOM_LIMIT: 20000 };
async function signed() {
  const lab = await local(fast);
  try {
    const trials = [];
    for (const n of [2, 3, 4])
      for (const batch of [false, true])
        trials.push(await moves(lab, n, batch));
    console.table(
      trials.map(
        ({
          n,
          batched,
          inbound,
          outbound,
          inBytes,
          outBytes,
          budgetWrites,
          delivery,
        }) => ({
          n,
          batched,
          inbound,
          outbound,
          inBytes,
          outBytes,
          budgetWrites,
          p95us: delivery.p95,
        }),
      ),
    );
    await record("moves", { trials });
  } finally {
    await lab.mf.dispose();
  }
}
async function idle() {
  const lab = await local();
  try {
    const r = await lab.room(2);
    const [h, g] = r.seats;
    g.ws.send(await g.send(0, new Uint8Array(1)));
    await h.binary();
    const before = await r.inspect();
    const seen = () => h.seen + g.seen;
    const initial = seen();
    const start = performance.now();
    await sleep(15000);
    const elapsedMs = performance.now() - start;
    const natural = await r.inspect();
    await r.evict();
    await r.advance(7200000);
    const after = await r.inspect();
    assert.equal(after.shared.left, before.shared.left);
    assert.equal(seen(), initial);
    const result = {
      rooms: 1,
      sockets: 2,
      elapsedMs,
      naturalRestored: natural.metrics.restored,
      simulatedIdleMs: 7200000,
      forcedRestored: after.metrics.restored,
      serverMessages: seen() - initial,
    };
    console.log(result);
    await record("idle", result);
  } finally {
    await lab.mf.dispose();
  }
}
function cpuMs() {
  // Process-wide child CPU including workerd's local proxy and GC. No arguments or addresses read.
  const rows = execFileSync("ps", ["-axo", "ppid=,time=,ucomm="], {
    encoding: "utf8",
  })
    .trim()
    .split("\n")
    .map((s) => s.trim().split(/\s+/))
    .filter(
      ([ppid, , name]) => Number(ppid) === process.pid && name === "workerd",
    );
  if (rows.length !== 1) return null;
  const [mins, secs] = rows[0][1].split(":").map(Number);
  return Math.round(1000 * (60 * mins + secs));
}
async function burst() {
  const lab = await local(fast);
  try {
    const r = await lab.room(2);
    const [h, g] = r.seats;
    const ledger = await lab.stats();
    const samples = [];
    const before = cpuMs();
    for (let block = 0; block < 12; block++) {
      if (block) await r.evict();
      const start = performance.now();
      // Pipeline 101 unique short frames across both 600-frame boundaries.
      const frames = await Promise.all(
        Array.from({ length: 101 }, (_, i) =>
          g.send(0, new Uint8Array([block, i])),
        ),
      );
      for (const frame of frames) g.ws.send(frame);
      for (let i = 0; i < frames.length; i++) {
        const plain = await h.receive(await h.binary());
        assert.ok(plain[0] === block && plain[1] === i);
      }
      const elapsedMs = performance.now() - start;
      const { metrics, shared, rows } = await r.inspect();
      const { wall, ...traffic } = metrics;
      assert.equal(traffic.restored, block ? 2 : 0);
      assert.equal(shared.left, 600 - (((block + 1) * 101) % 600));
      samples.push({
        ...traffic,
        elapsedMs,
        rows,
        left: shared.left,
        wall: summary(wall),
      });
    }
    const after = cpuMs();
    const cpuDeltaMs =
      after !== null && before !== null ? after - before : null;
    const budgetWrites = (await lab.stats()).rows.written - ledger.rows.written;
    assert.equal(budgetWrites, 3);
    console.log(
      "1212 ordered across 11 evictions, workerd CPU delta ms",
      cpuDeltaMs,
    );
    await record("burst", { samples, cpuDeltaMs, budgetWrites });
  } finally {
    await lab.mf.dispose();
  }
}
// Direct wall and CPU proxy for the synchronous path. Bundle the actual
// handler with an in-memory DurableObject base, no IO or network clock.
async function hot() {
  const result = await build({
    entryPoints: ["src/worker.ts"],
    bundle: true,
    format: "esm",
    write: false,
    plugins: [
      {
        name: "stub",
        setup(b) {
          b.onResolve({ filter: /^cloudflare:workers$/ }, () => ({
            namespace: "stub",
            path: "base",
          }));
          b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
            contents:
              "export class DurableObject {constructor(ctx,env){this.ctx=ctx;this.env=env}}",
          }));
        },
      },
    ],
  });
  const { Room } = await import(
    "data:text/javascript;base64," +
      Buffer.from(result.outputFiles[0].contents).toString("base64")
  );
  const room = new Room(
    {
      storage: {
        sql: {
          exec: () => ({ toArray: () => [], rowsRead: 0, rowsWritten: 0 }),
        },
      },
    },
    { ...fast, RELAY: true },
  );
  const n = 6000;
  let delivered = 0;
  const day = Math.floor(Date.now() / 86400000);
  room.session = {
    epoch: 1,
    members: Array.from({ length: 4 }, () => ({ used: true })),
  };
  room.shared = { day, left: n, room: { window: 0, used: 0 } };
  for (let seat = 0; seat < 4; seat++) {
    let attachment = { seat, epoch: 1, socket: { window: 0, used: 0 } };
    room.sockets.set(seat, {
      readyState: WebSocket.OPEN,
      send: () => delivered++,
      deserializeAttachment: () => structuredClone(attachment),
      serializeAttachment: (v: typeof attachment) => {
        attachment = structuredClone(v);
      },
    });
  }
  const frame = pack(
    1,
    ALL,
    Array.from({ length: 3 }, () => new Uint8Array(348)),
  );
  const durationsUs = [];
  const before = process.cpuUsage();
  for (let i = 0; i < n; i++) {
    const start = performance.now();
    room.webSocketMessage(room.sockets.get(0), frame.buffer);
    durationsUs.push(Math.round((performance.now() - start) * 1000));
  }
  const cpuUs = process.cpuUsage(before);
  assert.equal(delivered, n * 3);
  console.log("Node handler proxy us", summary(durationsUs), cpuUs);
  await record("handler", {
    bytes: frame.length,
    delivered,
    cpuUs,
    wall: summary(durationsUs),
    durationsUs,
  });
}
async function races() {
  const share = 0.05;
  const lab = await local({ ACCOUNT_SHARE: share });
  try {
    const trials = [];
    for (const kind of ["link", "renew"]) {
      const before = await lab.stats();
      const results = await Promise.all(
        Array.from({ length: 100 }, () => lab.budget(kind)),
      );
      const after = await lab.stats();
      const accepted = results.filter((d) => d.ok).length;
      assert.equal(after.rows.written - before.rows.written, accepted);
      trials.push({
        kind,
        accepted,
        attempts: results.length,
        decisions: results.map((d) => Number(d.ok)),
        reads: after.rows.read - before.rows.read - 1,
        writes: after.rows.written - before.rows.written,
        ledger: after.ledger,
      });
    }
    await record("races", { share, trials });
  } finally {
    await lab.mf.dispose();
  }
}
if (process.argv[2] === "races") await races();
else if (process.argv[2] === "idle") await idle();
else if (process.argv[2] === "moves") await signed();
else if (process.argv[2] === "burst") await burst();
else if (process.argv[2] === "handler") await hot();
else {
  // Separate processes for CPU attribution. Keep only a sleeping idle
  // fixture alongside the active benchmark at any one time.
  const { spawn } = await import("node:child_process");
  const run = (name: string) =>
    new Promise<void>((resolve, reject) => {
      const c = spawn(process.execPath, ["lab/bench.ts", name], {
        stdio: "inherit",
      });
      c.on("exit", (code) => (code === 0 ? resolve() : reject(Error(name))));
    });
  await Promise.all([
    run("idle"),
    (async () => {
      for (const task of ["moves", "burst", "handler", "races"])
        await run(task);
    })(),
  ]);
}
