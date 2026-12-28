import { DurableObject } from "cloudflare:workers";
import { zero } from "./metrics.ts";

interface Env {
  ROOMS: DurableObjectNamespace<Room>;
  ORIGIN: string;
  TICKET_MS: number;
  LEASE_MS: number;
  EMPTY_MS: number;
  METER: Fetcher;
}
type Seat = {
  id: string;
  resume: string;
  ticket?: string;
  until: number;
  lease: number;
  generation: number;
};
type State = {
  code: string;
  invite: string;
  host: string;
  epoch: number;
  seats: Seat[];
  emptyUntil: number;
};
type Attachment = {
  id: string;
  generation: number;
  window: number;
  used: number;
};
const deny = () => new Response(null, { status: 403 });
const uid = () => crypto.randomUUID();
const capability = () => uid() + uid();
const bytes = (str: string) => new TextEncoder().encode(str).length;

export default {
  async fetch(req: Request, env: Env) {
    const path = new URL(req.url).pathname;
    if (path === "/" && req.method === "GET")
      return new Response("<!doctype html><title>Local RTC lab</title>", {
        headers: { "Content-Type": "text/html" },
      });
    if (req.headers.get("Origin") !== env.ORIGIN) return deny();
    const create = path === "/rooms";
    const route = path.match(
      /^\/rooms\/([a-f0-9-]{36})\/(join|resume|session)$/,
    );
    if (!create && !route) return deny();
    const ws = route?.[2] === "session";
    if (
      ws
        ? req.method !== "GET" ||
          req.headers.get("Upgrade")?.toLowerCase() !== "websocket"
        : req.method !== "POST" ||
          Number(req.headers.get("Content-Length") ?? Infinity) > 1024
    )
      return deny();
    const code = route?.[1] ?? uid();
    return env.ROOMS.getByName(code).fetch(
      new Request(
        env.ORIGIN + "/rooms/" + code + "/" + (route?.[2] ?? "create"),
        req,
      ),
    );
  },
} satisfies ExportedHandler<Env>;

export class Room extends DurableObject<Env> {
  private state?: State;
  private sockets = new Map<string, WebSocket>();
  private delta = zero();
  private scheduled = 0;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.delta.boots++;
    this.sql(
      "CREATE TABLE IF NOT EXISTS room (id INTEGER PRIMARY KEY, body TEXT NOT NULL)",
    );
    const row = this.sql("SELECT body FROM room WHERE id=1")[0];
    if (row) this.state = JSON.parse(String(row.body));
    for (const ws of ctx.getWebSockets()) {
      const a: Attachment = ws.deserializeAttachment();
      if (
        this.state?.seats.some(
          (s) => s.id === a.id && s.generation === a.generation,
        )
      ) {
        this.sockets.set(a.id, ws);
        this.delta.restored++;
      }
    }
  }
  private sql(query: string, ...args: string[]) {
    const cursor = this.ctx.storage.sql.exec(query, ...args);
    const rows = cursor.toArray();
    this.delta.rowsRead += cursor.rowsRead;
    this.delta.rowsWritten += cursor.rowsWritten;
    return rows;
  }
  // Test-only sink. No request, frame, credential or attachment leaves the DO.
  private flush() {
    const stats = this.delta;
    this.delta = zero();
    this.ctx.waitUntil(
      this.env.METER.fetch("https://meter.invalid/", {
        method: "POST",
        body: JSON.stringify(stats),
      }),
    );
  }
  private save() {
    const r = this.state!;
    this.sql("INSERT OR REPLACE INTO room VALUES(1,?)", JSON.stringify(r));
    const deadline = Math.min(
      ...r.seats.map((s) => s.lease || Infinity),
      r.emptyUntil || Infinity,
    );
    if (Number.isFinite(deadline) && deadline !== this.scheduled) {
      this.scheduled = deadline;
      this.delta.alarmSets++;
      this.ctx.waitUntil(this.ctx.storage.setAlarm(deadline));
    }
  }
  private send(ws: WebSocket, body: object) {
    if (ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify(body));
    this.delta.wsOut++;
  }
  private broadcast(kind: string, extra: object = {}) {
    const { host, epoch } = this.state!;
    for (const ws of this.sockets.values())
      this.send(ws, {
        kind,
        host,
        epoch,
        online: [...this.sockets.keys()],
        ...extra,
      });
  }
  async fetch(req: Request) {
    this.delta.http++;
    try {
      const [, , code, action] = new URL(req.url).pathname.split("/");
      const data =
        action === "session"
          ? {}
          : await req.json<Record<string, unknown>>().catch(() => null);
      if (!data || typeof data !== "object") return deny();
      const now = Date.now();
      const id = uid();
      if (action === "create" && !this.state) {
        this.state = {
          code,
          invite: capability(),
          host: id,
          epoch: 1,
          seats: [],
          emptyUntil: now + this.env.EMPTY_MS,
        };
      }
      const r = this.state;
      if (!r || r.code !== code || (r.emptyUntil && now >= r.emptyUntil))
        return deny();
      if (action === "session") {
        this.delta.upgrades++;
        const [protocol, key] =
          req.headers.get("Sec-WebSocket-Protocol")?.split(/,\s*/) ?? [];
        const s = r.seats.find((s) => key && s.ticket === key);
        if (protocol !== "lab" || !s || s.until <= now || s.lease <= now)
          return deny();
        delete s.ticket;
        s.lease = 0;
        r.emptyUntil = 0;
        const [client, ws] = Object.values(new WebSocketPair());
        this.ctx.acceptWebSocket(ws);
        ws.serializeAttachment({
          id: s.id,
          generation: s.generation,
          window: now,
          used: 0,
        } satisfies Attachment);
        this.sockets.set(s.id, ws);
        this.save();
        this.broadcast("ROSTER");
        return new Response(null, {
          status: 101,
          webSocket: client,
          headers: { "Sec-WebSocket-Protocol": "lab" },
        });
      }
      let seat: Seat;
      if (action === "resume") {
        const s = r.seats.find((s) => s.resume === data.resume);
        if (!s || (s.lease && s.lease <= now)) return deny();
        seat = s;
        const old = this.sockets.get(s.id);
        this.sockets.delete(s.id);
        old?.close(4001, "replaced");
        if (!this.sockets.size) r.emptyUntil = now + this.env.EMPTY_MS;
      } else {
        if (
          action === "join" &&
          (r.invite !== data.invite || r.seats.length >= 4)
        )
          return deny();
        seat = { id, resume: "", generation: 0, until: 0, lease: 0 };
        r.seats.push(seat);
      }
      seat.generation++;
      seat.ticket = capability();
      seat.resume = capability();
      seat.until = now + this.env.TICKET_MS;
      seat.lease = now + this.env.LEASE_MS;
      this.save();
      return Response.json(
        {
          code,
          id: seat.id,
          invite: action === "create" ? r.invite : undefined,
          resume: seat.resume,
          ticket: seat.ticket,
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    } finally {
      this.flush();
    }
  }
  webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    this.delta.wsIn++;
    try {
      const a: Attachment = ws.deserializeAttachment();
      const r = this.state;
      const reject = (reason: string) =>
        this.send(ws, { kind: "REJECT", reason });
      if (!r || this.sockets.get(a.id) !== ws) return;
      if (Date.now() - a.window >= 1000) {
        a.window = Date.now();
        a.used = 0;
      }
      a.used++;
      ws.serializeAttachment(a);
      if (a.used > 100) {
        ws.close(4008, "rate");
        return;
      }
      if (typeof raw !== "string" || bytes(raw) > 16384) return reject("size");
      let m;
      try {
        m = JSON.parse(raw);
      } catch {
        return reject("format");
      }
      if (!m || typeof m !== "object" || "from" in m || "room" in m)
        return reject("format");
      if (m.epoch !== r.epoch) return reject("epoch");
      if (m.kind === "CLAIM") {
        if (this.sockets.has(r.host)) return reject("online");
        // Synchronous check + mutation + SQLite commit before any yield or notification.
        this.ctx.storage.transactionSync(() => {
          r.host = a.id;
          r.epoch++;
          this.save();
        });
        this.broadcast("TRANSFER");
        return;
      }
      const target = this.sockets.get(m.to);
      if (!target || a.id === m.to || (r.host !== m.to && r.host !== a.id))
        return reject("route");
      if (!["READY", "OFFER", "ANSWER", "ICE"].includes(m.kind))
        return reject("kind");
      const p = m.payload;
      if (
        m.kind === "READY"
          ? m.to !== r.host || p !== null
          : m.kind === "ICE"
            ? typeof p?.candidate !== "string" ||
              !p.candidate.startsWith("candidate:") ||
              bytes(p.candidate) > 2048
            : p?.type !== m.kind.toLowerCase() ||
              typeof p.sdp !== "string" ||
              !p.sdp.startsWith("v=0")
      )
        return reject("format");
      this.send(target, {
        from: a.id,
        kind: m.kind,
        epoch: r.epoch,
        payload: p,
      });
    } finally {
      this.flush();
    }
  }
  webSocketClose(ws: WebSocket) {
    try {
      const a: Attachment = ws.deserializeAttachment();
      if (this.sockets.get(a.id) !== ws) return;
      this.delta.closed++;
      ws.close(1000, "closed");
      this.sockets.delete(a.id);
      const r = this.state!;
      r.seats.find((s) => s.id === a.id)!.lease =
        Date.now() + this.env.LEASE_MS;
      if (!this.sockets.size) r.emptyUntil = Date.now() + this.env.EMPTY_MS;
      this.save();
      this.broadcast("ROSTER");
    } finally {
      this.flush();
    }
  }
  webSocketError(ws: WebSocket) {
    this.webSocketClose(ws);
  }
  alarm() {
    this.delta.alarms++;
    this.scheduled = 0;
    const now = Date.now();
    const r = this.state;
    if (r) {
      if (r.emptyUntil && r.emptyUntil <= now) {
        this.sql("DELETE FROM room WHERE id=1");
        this.state = undefined;
        this.delta.deleted++;
      } else {
        const prev = r.seats.length;
        r.seats = r.seats.filter((s) => !s.lease || s.lease > now);
        if (
          prev !== r.seats.length ||
          r.emptyUntil ||
          r.seats.some((s) => s.lease)
        )
          this.save();
      }
    }
    this.flush();
  }
}
