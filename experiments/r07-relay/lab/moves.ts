import { DatabaseSync } from "node:sqlite";
import { mkdirSync, rmSync } from "node:fs";
import assert from "node:assert/strict";
import type { Lab, Room } from "./local.ts";
import { ALL } from "../src/wire.ts";
type Bytes = Uint8Array<ArrayBuffer>;
const concat = (...arrays: Bytes[]) =>
  new Uint8Array(arrays.flatMap((a) => [...a]));
const algo = { name: "ECDSA", hash: "SHA-256" };
const { subtle } = crypto;
export function summary(data: number[]) {
  const sorted = [...data].sort((a, b) => a - b);
  const percentile = (p: number) => sorted[Math.ceil(p * sorted.length) - 1];
  return {
    n: data.length,
    p50: percentile(0.5),
    p95: percentile(0.95),
    max: percentile(1),
  };
}
// One ordered application frame. Timings exclude encryption and decryption.
// The next protocol step supplies evidence of receipt; no extra ACK frames.
async function transmit(
  r: Room,
  from: number,
  to: number,
  body: Bytes,
  deliveryUs: number[],
) {
  const targets = to === ALL ? r.seats.slice(1) : [r.seats[to]];
  const frame = await r.seats[from].send(to, body);
  const start = performance.now();
  r.seats[from].ws.send(frame);
  const out = await Promise.all(targets.map((t) => t.binary()));
  deliveryUs.push(Math.round((performance.now() - start) * 1000));
  const received = await Promise.all(targets.map((t, i) => t.receive(out[i])));
  for (const copy of received) assert.ok(Buffer.from(copy).equals(body));
  return received;
}
export async function moves(
  lab: Lab,
  n: number,
  batched: boolean,
  count = 150,
) {
  const r = await lab.room(n);
  const before = await r.inspect();
  const budget = await lab.stats();
  const deliveryUs: number[] = [];
  const tx = (from: number, to: number, data: Bytes) =>
    transmit(r, from, to, data, deliveryUs);
  try {
    await signedMatch(r.name, n, count, batched, tx);
    const after = await r.inspect();
    const ledger = await lab.stats();
    const { wall, ...traffic } = after.metrics;
    assert.equal(traffic.inbound, (n + 2) * count - (batched ? count - 1 : 0));
    assert.equal(
      traffic.outbound,
      (3 * n - 2) * count - (batched ? (count - 1) * (n - 1) : 0),
    );
    assert.equal(after.rows.written, before.rows.written);
    assert.equal(
      ledger.rows.written - budget.rows.written,
      Math.ceil(traffic.inbound / 600),
    );
    return {
      n,
      batched,
      count,
      votes: n * count,
      ...traffic,
      roomWrites: after.rows.written - before.rows.written,
      roomReads: after.rows.read - before.rows.read,
      budgetWrites: ledger.rows.written - budget.rows.written,
      budgetReads: ledger.rows.read - budget.rows.read - 1,
      workerdClockMs: summary(wall),
      delivery: summary(deliveryUs),
      deliveryUs,
    };
  } finally {
    r.seats.forEach((s) => s.ws.close());
  }
}

export async function signedMatch(
  room: string,
  n: number,
  count: number,
  batched: boolean,
  tx: (from: number, to: number, body: Bytes) => Promise<Bytes[]>,
) {
  const signers = await Promise.all(
    Array.from({ length: n }, () =>
      subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, [
        "sign",
        "verify",
      ]),
    ),
  );
  // Local stand-in for per-seat durable vote storage. Unique revision lock,
  // synchronous commit before send. No keys or game data are recorded.
  mkdirSync(".work", { recursive: true });
  const file = ".work/" + crypto.randomUUID() + ".db";
  const db = new DatabaseSync(file);
  db.exec(
    "CREATE TABLE votes(seat INTEGER,rev INTEGER,signature BLOB,PRIMARY KEY(seat,rev))",
  );
  const put = db.prepare("INSERT INTO votes VALUES(?,?,?)");
  const context = new TextEncoder().encode(JSON.stringify([room, 1]));
  const vote = async (i: number, rev: number, entry: Bytes) => {
    const signature = new Uint8Array(
      await subtle.sign(algo, signers[i].privateKey, entry),
    );
    put.run(i, rev, signature);
    return signature;
  };
  const verify = async (i: number, entry: Bytes, sig: Bytes) => {
    assert.ok(await subtle.verify(algo, signers[i].publicKey, sig, entry));
  };
  const check = async (entry: Bytes, cert: Bytes) => {
    assert.equal(cert.length, n * 64);
    await Promise.all(
      signers.map((_, i) => verify(i, entry, cert.slice(64 * i, 64 * (i + 1)))),
    );
  };
  let prev: Bytes = new Uint8Array(0),
    certificate: Bytes = new Uint8Array(0);
  try {
    for (let rev = 1; rev <= count; rev++) {
      const actor = 1 + ((rev - 1) % (n - 1));
      const action = new Uint8Array(64);
      new DataView(action.buffer).setUint32(0, rev);
      action[4] = actor;
      const [request] = await tx(actor, 0, action);
      const entry = new Uint8Array(
        await subtle.digest("SHA-256", concat(context, prev, request)),
      );
      const signed = await vote(0, rev, entry);
      const proposals = await tx(0, ALL, concat(request, signed, certificate));
      const votes = [signed];
      for (const [index, p] of proposals.entries()) {
        if (rev > 1) await check(prev, p.slice(128));
        const local = new Uint8Array(
          await subtle.digest("SHA-256", concat(context, prev, p.slice(0, 64))),
        );
        await verify(0, local, p.slice(64, 128));
        const [signature] = await tx(
          index + 1,
          0,
          await vote(index + 1, rev, local),
        );
        await verify(index + 1, entry, signature);
        votes.push(signature);
      }
      // Never advance until every signature is present. Even in the
      // batched run, the terminal certificate is always delivered alone.
      certificate = concat(...votes);
      if (!batched || rev === count)
        for (const c of await tx(0, ALL, certificate)) await check(entry, c);
      prev = entry;
    }
    return count;
  } finally {
    db.close();
    rmSync(file);
  }
}
