// Miniflare harness adapted from R-02. Never print payloads or runtime logs.
import { convertV4MiniflareOptions, Miniflare, Log, LogLevel } from "miniflare";
import { build } from "esbuild";
import { createServer } from "node:net";
import { lookup } from "node:dns/promises";
import { once } from "node:events";
import { randomBytes, createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { endpoint, identity, pub } from "../src/crypto.ts";
import type { Decision, Ledger } from "../src/budget.ts";

const loopback = (await lookup("localhost", { family: 4 })).address;
if (!loopback.startsWith("127.")) throw Error("loopback required");
const source = await readFile("src/worker.ts", "utf8");
// Wrap only for local measurements. performance.now may be frozen inside an event.
const bundle = await build({
  stdin: {
    contents:
      source +
      `
  const original = Room.prototype.webSocketMessage
  Room.prototype.webSocketMessage = function(ws,raw) {
    if (this.env.TRACE_FRAME && raw instanceof ArrayBuffer) this.metrics.trace = Array.from(new Uint8Array(raw))
    const start = performance.now()
    const finish = () => (this.metrics.wall ??= []).push(performance.now()-start)
    const pending = original.call(this,ws,raw)
    if (pending) return pending.finally(finish)
    finish()
  }`,
    loader: "ts",
    resolveDir: process.cwd() + "/src",
  },
  bundle: true,
  format: "esm",
  external: ["cloudflare:workers"],
  write: false,
});
export async function local(
  config: Record<string, number | boolean> = {},
  canary = "",
  initialize = true,
) {
  const probe = createServer().listen(0, loopback);
  await once(probe, "listening");
  const address = probe.address();
  if (!address || typeof address === "string") throw Error("port");
  const port = address.port,
    origin = "http://" + loopback + ":" + port;
  probe.close();
  const logs = { seen: 0, hit: false };
  class Capture extends Log {
    override log(line: string) {
      logs.seen++;
      if (canary && line.includes(canary)) logs.hit = true;
    }
  }
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      name: "lab",
      host: loopback,
      port,
      log: new Capture(LogLevel.DEBUG),
      modules: true,
      script: bundle.outputFiles[0].text,
      compatibilityDate: "2026-09-01",
      durableObjects: {
        ROOMS: { className: "Room", useSQLite: true },
        BUDGET: { className: "Budget", useSQLite: true },
      },
      bindings: {
        ORIGIN: origin,
        LAB: true,
        RELAY: true,
        TRACE_FRAME: !!canary,
        SOCKET_LIMIT: 100,
        ROOM_LIMIT: 200,
        ...config,
      },
    }),
  );
  await mf.ready;
  const post = (path: string, body = "") =>
    mf.dispatchFetch(origin + path, {
      method: "POST",
      headers: { Origin: origin },
      body,
    });
  const budget = async (kind: string) =>
    (await (await post("/lab/" + kind)).json()) as Decision;
  const stats = async () =>
    (await (await post("/lab/stats")).json()) as {
      ledger: Ledger;
      rows: { read: number; written: number };
    };
  if (initialize) await post("/lab/init");
  const issue = async (n: number) => {
    const keys = await Promise.all(Array.from({ length: n }, () => identity()));
    const roster = await Promise.all(keys.map(pub));
    const tickets = keys.map(() => randomBytes(16).toString("hex"));
    const members = tickets.map((ticket, i) => ({
      ticketHash: createHash("sha256").update(ticket).digest("base64"),
      key: Buffer.from(roster[i]).toString("base64"),
    }));
    const response = await post("/create", JSON.stringify(members));
    if (!response.ok) throw Error("admission");
    const { name } = (await response.json()) as { name: string };
    const clients = await Promise.all(
      keys.map((own, i) => endpoint(name, 1, i, own, roster)),
    );
    const connect = (i: number) =>
      mf.dispatchFetch(origin + "/" + name + "/session", {
        headers: {
          Origin: origin,
          Upgrade: "websocket",
          "Sec-WebSocket-Protocol": "lab, " + tickets[i],
        },
      });
    const open = async (i: number) => {
      const ws = (await connect(i)).webSocket;
      if (!ws) throw Error("upgrade");
      const queue: (ArrayBuffer | string)[] = [];
      const readers: ((v: ArrayBuffer | string) => void)[] = [];
      let seen = 0;
      ws.addEventListener("message", ({ data: raw }) => {
        const data = raw instanceof Uint8Array ? raw.slice().buffer : raw;
        seen++;
        const next = readers.shift();
        if (next) next(data);
        else queue.push(data);
      });
      const closed = new Promise<string>((resolve) =>
        ws.addEventListener("close", (e) => resolve(e.reason)),
      );
      ws.accept();
      const take = () =>
        new Promise<ArrayBuffer | string>((resolve, reject) => {
          const first = queue.shift();
          if (first !== undefined) return resolve(first);
          const timer = setTimeout(
            () => reject(Error("missing message")),
            4000,
          );
          readers.push((v) => {
            clearTimeout(timer);
            resolve(v);
          });
        });
      const control = async () => JSON.parse(String(await take()));
      const binary = async () => {
        const b = await take();
        if (typeof b === "string")
          throw Error("unexpected control: " + JSON.parse(b).reason);
        return b;
      };
      if ((await control()).seat !== i) throw Error("seat");
      return {
        ws,
        take,
        control,
        binary,
        closed,
        get seen() {
          return seen;
        },
        ...clients[i],
      };
    };
    const inspect = async () =>
      (await (await post("/" + name + "/inspect")).json()) as {
        shared: { left: number; leased: boolean };
        metrics: {
          restored: number;
          inbound: number;
          outbound: number;
          inBytes: number;
          outBytes: number;
          grants: number;
          wall: number[];
          trace?: number[];
        };
        rows: { read: number; written: number };
      };
    const evict = () =>
      mf.unsafeEvictDurableObject("lab", "Room", {
        name,
        webSockets: "hibernate",
      });
    const advance = (ms: number) => post("/" + name + "/advance", String(ms));
    return { name, open, connect, inspect, evict, advance, tickets };
  };
  const room = async (n: number) => {
    const r = await issue(n);
    const seats = await Promise.all(
      Array.from({ length: n }, (_, i) => r.open(i)),
    );
    return { ...r, seats };
  };
  return { mf, origin, post, budget, stats, issue, room, logs };
}
export type Lab = Awaited<ReturnType<typeof local>>;
export type Room = Awaited<ReturnType<Lab["room"]>>;
