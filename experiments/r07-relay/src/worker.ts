import { DurableObject } from "cloudflare:workers";
import {
  initial,
  reserve,
  denied,
  dayOf,
  leaseSize,
  type Kind,
  type Decision,
} from "./budget.ts";
import { ALL, MAX, pack, unpack } from "./wire.ts";

interface Env {
  ROOMS: DurableObjectNamespace<Room>;
  BUDGET: DurableObjectNamespace<Budget>;
  ORIGIN: string;
  ACCOUNT_SHARE?: number;
  RELAY: boolean;
  LAB: boolean;
  SOCKET_LIMIT: number;
  ROOM_LIMIT: number;
  FIX_WINDOW?: boolean;
  FAIL_START?: boolean;
}
const deny = (status = 403) => new Response(null, { status });
const budget = (env: Env) => env.BUDGET.getByName("account");
const hash = async (ticket: string) => {
  const buf = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(ticket),
  );
  return btoa(String.fromCharCode(...new Uint8Array(buf)));
};
const ticketPattern = /^[a-f0-9]{32}$/;
export default {
  async fetch(req: Request, env: Env) {
    const path = new URL(req.url).pathname;
    if (env.LAB && path === "/")
      return new Response("<!doctype html><title>R07</title>", {
        headers: { "content-type": "text/html" },
      });
    if (req.headers.get("Origin") !== env.ORIGIN) return deny();
    if (env.LAB && path.startsWith("/lab/")) return budget(env).fetch(req);
    if (path === "/create" && req.method === "POST") {
      const name = crypto.randomUUID();
      const res = await env.ROOMS.getByName(name).fetch(req);
      return res.ok
        ? Response.json({ name, ...(await res.json<object>()) })
        : res;
    }
    const m = path.match(/^\/([a-f0-9-]{36})\/(session|inspect|advance)$/);
    if (!m) return deny();
    if (m[2] === "session") {
      const key = req.headers
        .get("Sec-WebSocket-Protocol")
        ?.match(/^lab,\s*([a-f0-9]{32})$/);
      if (!key || req.headers.get("Upgrade")?.toLowerCase() !== "websocket")
        return deny();
    } else if (!env.LAB) return deny();
    return env.ROOMS.getByName(m[1]).fetch(req);
  },
} satisfies ExportedHandler<Env>;

const stats = () => ({ read: 0, written: 0 });
function sql(
  ctx: DurableObjectState,
  rows: ReturnType<typeof stats>,
  query: string,
  ...args: string[]
) {
  const cursor = ctx.storage.sql.exec(query, ...args);
  const result = cursor.toArray();
  rows.read += cursor.rowsRead;
  rows.written += cursor.rowsWritten;
  return result[0]?.body as string | undefined;
}
export class Budget extends DurableObject<Env> {
  private rows = stats();
  private offset = 0;
  async fetch(req: Request) {
    const path = new URL(req.url).pathname;
    const run = (query: string, ...args: string[]) =>
      sql(this.ctx, this.rows, query, ...args);
    const today = () => dayOf(Date.now() + this.offset);
    if (this.env.LAB && path === "/lab/init") {
      // Explicit fresh-account fixture only. Missing state on a live call is never zero.
      run(
        "CREATE TABLE IF NOT EXISTS ledger (id INTEGER PRIMARY KEY, body TEXT NOT NULL)",
      );
      run(
        "INSERT OR IGNORE INTO ledger VALUES(1,?)",
        JSON.stringify(initial(today())),
      );
      return new Response(null);
    }
    if (this.env.LAB && path === "/lab/next") {
      this.offset += 86400000;
      return new Response(null);
    }
    const read = () =>
      JSON.parse(run("SELECT body FROM ledger WHERE id=1") ?? "null");
    if (this.env.LAB && path === "/lab/stats")
      return Response.json({ ledger: read(), rows: this.rows });
    const kind = path.split("/").pop() as Kind;
    try {
      if (this.env.FAIL_START && ["first", "renew"].includes(kind))
        throw Error("unavailable");
      const result = this.ctx.storage.transactionSync(() => {
        const ledger = read();
        const d = reserve(ledger, kind, today(), this.env.ACCOUNT_SHARE);
        if (d.ok)
          run("UPDATE ledger SET body=? WHERE id=1", JSON.stringify(ledger));
        return d;
      });
      return Response.json(result);
    } catch {
      return Response.json(denied());
    }
  }
}

type Member = { ticketHash: string; key: string; used: boolean };
type Session = { epoch: number; until: number; members: Member[] };
type Counter = { window: number; used: number };
type Shared = {
  day: number;
  left: number;
  signals: number;
  leased: boolean;
  refused: string;
  room: Counter;
};
type Attachment = {
  seat: number;
  epoch: number;
  socket: Counter;
  shared: Shared;
};
const counter = (): Counter => ({ window: -1, used: 0 });
function tick(c: Counter, time: number, limit: number) {
  const window = Math.floor(time / 1000);
  if (window > c.window) {
    c.window = window;
    c.used = 0;
  }
  return ++c.used <= limit;
}
const empty = (day: number): Shared => ({
  day,
  left: 0,
  signals: 0,
  leased: false,
  refused: "",
  room: counter(),
});
export class Room extends DurableObject<Env> {
  private rows = stats();
  private session?: Session;
  private sockets = new Map<number, WebSocket>();
  private shared = empty(-1);
  private offset = 0;
  private metrics = {
    restored: 0,
    inbound: 0,
    outbound: 0,
    inBytes: 0,
    outBytes: 0,
    grants: 0,
    signal: 0,
  };
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    if (
      !sql(
        ctx,
        this.rows,
        "SELECT name AS body FROM sqlite_master WHERE type='table' AND name='session'",
      )
    )
      return;
    const body = sql(ctx, this.rows, "SELECT body FROM session WHERE id=1");
    if (body) this.session = JSON.parse(body);
    for (const ws of ctx.getWebSockets()) {
      const a: Attachment = ws.deserializeAttachment();
      if (
        this.session?.epoch === a.epoch &&
        this.session.members[a.seat]?.used &&
        ws.readyState === WebSocket.OPEN
      ) {
        this.sockets.set(a.seat, ws);
        this.shared = a.shared;
        this.metrics.restored++;
      }
    }
  }
  private now() {
    return Date.now() + this.offset;
  }
  private save() {
    sql(
      this.ctx,
      this.rows,
      "INSERT OR REPLACE INTO session VALUES(1,?)",
      JSON.stringify(this.session),
    );
  }
  private async grant(kind: Kind): Promise<Decision> {
    try {
      const response = await budget(this.env).fetch(
        "https://budget.invalid/" + kind,
      );
      if (response.ok) {
        const d = await response.json<Decision>();
        if (d.ok === false && typeof d.reason === "string" && d.reason)
          return d;
        if (
          d.ok === true &&
          d.day === dayOf(this.now()) &&
          d.count === (kind === "first" || kind === "renew" ? leaseSize : 1)
        )
          return d;
      }
    } catch {
      /* No speculative credit on a lost reply. */
    }
    return denied();
  }
  async fetch(req: Request) {
    const action = new URL(req.url).pathname.split("/").pop();
    if (action === "create") {
      // Fixture for ADR-0004's previously admitted, fixed roster. Each
      // client contributes a one-use ticket digest and a public ECDH key.
      const members = await req.json<Member[]>().catch(() => null);
      if (
        !Array.isArray(members) ||
        members.length < 2 ||
        members.length > 4 ||
        members.some(
          (m) =>
            !m ||
            !/^[A-Za-z0-9+/]{43}=$/.test(m.ticketHash) ||
            !/^[A-Za-z0-9+/]{87}=$/.test(m.key),
        ) ||
        new Set(members.map((m) => m.ticketHash)).size !== members.length
      )
        return deny();
      return this.ctx.blockConcurrencyWhile(async () => {
        if (this.session) return deny();
        const d = await this.grant("link");
        if (!d.ok) return Response.json(d, { status: 429 });
        sql(
          this.ctx,
          this.rows,
          "CREATE TABLE session (id INTEGER PRIMARY KEY, body TEXT NOT NULL)",
        );
        this.session = {
          epoch: 1,
          until: this.now() + 30000,
          members: members.map(({ ticketHash, key }) => ({
            ticketHash,
            key,
            used: false,
          })),
        };
        this.save();
        return Response.json({ warning: d.warning });
      });
    }
    if (this.env.LAB && action === "advance") {
      this.offset += Number(await req.text());
      return new Response(null);
    }
    if (this.env.LAB && action === "inspect") {
      const stored = sql(
        this.ctx,
        stats(),
        "SELECT body FROM session WHERE id=1",
      );
      return Response.json({
        stored,
        attachments: [...this.sockets.values()].map((ws) =>
          ws.deserializeAttachment(),
        ),
        metrics: this.metrics,
        shared: this.shared,
        rows: this.rows,
      });
    }
    const s = this.session;
    if (!s || action !== "session") return deny();
    const ticket = req.headers.get("Sec-WebSocket-Protocol")?.split(/,\s*/)[1];
    if (!ticket || !ticketPattern.test(ticket)) return deny();
    const digest = await hash(ticket);
    const seat = s.members.findIndex((m) => m.ticketHash === digest && !m.used);
    if (seat < 0 || this.now() >= s.until) return deny();
    s.members[seat].used = true;
    s.members[seat].ticketHash = "";
    this.save();
    const [client, ws] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(ws);
    ws.serializeAttachment({
      seat,
      epoch: s.epoch,
      socket: counter(),
      shared: this.shared,
    } satisfies Attachment);
    this.sockets.set(seat, ws);
    ws.send(
      JSON.stringify({
        kind: "ROSTER",
        epoch: s.epoch,
        seat,
        keys: s.members.map((m) => m.key),
      }),
    );
    return new Response(null, {
      status: 101,
      webSocket: client,
      headers: { "Sec-WebSocket-Protocol": "lab" },
    });
  }
  // Replicate the same remaining credit to every live attachment. Losing
  // the last socket discards credit, never recreates it.
  private checkpoint(ws: WebSocket, a: Attachment) {
    for (const peer of this.sockets.values()) {
      const state: Attachment = peer === ws ? a : peer.deserializeAttachment();
      state.shared = this.shared;
      peer.serializeAttachment(state);
    }
  }
  webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const s = this.session;
    const a: Attachment = ws.deserializeAttachment();
    if (
      !s ||
      this.sockets.get(a.seat) !== ws ||
      !s.members[a.seat]?.used ||
      a.epoch !== s.epoch
    ) {
      ws.close(4001, "membership");
      return;
    }
    const reject = (reason: string) =>
      ws.send(JSON.stringify({ kind: "PAUSE", reason }));
    const now = this.now();
    const day = dayOf(now);
    if (day < this.shared.day) return reject("budget unknown");
    if (day > this.shared.day) this.shared = empty(day);
    const windowTime = this.env.LAB && this.env.FIX_WINDOW ? 0 : now;
    const socketOk = tick(a.socket, windowTime, this.env.SOCKET_LIMIT);
    const roomOk = tick(this.shared.room, windowTime, this.env.ROOM_LIMIT);
    if (!socketOk || !roomOk) {
      this.checkpoint(ws, a);
      ws.close(4008, socketOk ? "room rate" : "socket rate");
      return;
    }
    const route = (to: number) =>
      to !== a.seat &&
      (a.seat === 0 || to === 0) &&
      this.sockets.get(to)?.readyState === WebSocket.OPEN;
    // Same hibernating connection for signaling. Text never enters the binary lane.
    if (typeof raw === "string") {
      // Bound even valid-looking signaling to R-06's 4p x3 allowance.
      this.shared.signals++;
      this.checkpoint(ws, a);
      if (this.shared.signals > 33 * 3 * 3)
        return ws.close(4008, "signal rate");
      if (new TextEncoder().encode(raw).length > MAX) return reject("size");
      let m;
      try {
        m = JSON.parse(raw);
      } catch {
        return reject("format");
      }
      if (
        !m ||
        !["READY", "OFFER", "ANSWER", "ICE"].includes(m.kind) ||
        "from" in m ||
        m.epoch !== s.epoch ||
        !route(m.to)
      )
        return reject("signal");
      const p = m.payload;
      if (
        m.kind === "READY"
          ? m.to !== 0 || p != null
          : m.kind === "ICE"
            ? typeof p?.candidate !== "string" ||
              !p.candidate.startsWith("candidate:")
            : p?.type !== m.kind.toLowerCase() ||
              typeof p.sdp !== "string" ||
              !p.sdp.startsWith("v=0")
      )
        return reject("signal");
      this.sockets.get(m.to)!.send(
        JSON.stringify({
          kind: m.kind,
          from: a.seat,
          epoch: s.epoch,
          payload: m.payload,
        }),
      );
      this.metrics.signal++;
      return;
    }
    this.metrics.inbound++;
    this.metrics.inBytes += raw.byteLength;
    const refuse = (reason: string) => {
      this.checkpoint(ws, a);
      reject(reason);
    };
    if (this.env.RELAY !== true) return refuse("relay disabled");
    let f;
    try {
      f = unpack(raw);
    } catch (e) {
      return refuse((e as Error).message);
    }
    if (f.epoch !== s.epoch) return refuse("epoch");
    const targets =
      f.to === ALL && a.seat === 0
        ? s.members.map((_, i) => i).slice(1)
        : [f.to];
    if (
      f.from !== ALL ||
      targets.length !== f.records.length ||
      !targets.every(route)
    )
      return refuse("route");
    const deliver = () => {
      if (dayOf(this.now()) !== day || !targets.every(route))
        return refuse("retry");
      this.shared.left--;
      this.checkpoint(ws, a);
      targets.forEach((to, i) => {
        const out = pack(s.epoch, f.to, [f.records[i]]);
        out[4] = a.seat;
        this.sockets.get(to)!.send(out);
        this.metrics.outbound++;
        this.metrics.outBytes += out.length;
      });
    };
    if (this.shared.refused) return refuse(this.shared.refused);
    if (this.shared.left > 0) return deliver();
    // Hold subsequent events at the boundary, including simultaneous sends.
    // No speculative tail lease and no client-visible retry on success.
    return this.ctx.blockConcurrencyWhile(async () => {
      const d = await this.grant(this.shared.leased ? "renew" : "first");
      if (!d.ok) {
        this.shared.refused = d.reason;
        this.checkpoint(ws, a);
        for (const peer of this.sockets.values())
          peer.send(JSON.stringify({ kind: "PAUSE", reason: d.reason }));
        return;
      }
      this.metrics.grants++;
      this.shared.left = d.count;
      this.shared.leased = true;
      deliver();
    });
  }
  webSocketClose(ws: WebSocket) {
    const a: Attachment = ws.deserializeAttachment();
    if (this.sockets.get(a.seat) === ws) this.sockets.delete(a.seat);
    ws.close(1000, "closed");
  }
  webSocketError(ws: WebSocket) {
    this.webSocketClose(ws);
  }
}
