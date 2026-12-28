import { Link, delay, sleep } from "./link.ts";
type Seat = {
  code: string;
  id: string;
  resume: string;
  invite?: string;
  ticket: string;
};
type Join = { code: string; invite: string };
type Frame = {
  kind: string;
  epoch: number;
  host: string;
  online: string[];
  reason: string;
  from: string;
  payload: RTCSessionDescriptionInit | RTCIceCandidateInit;
};

export class Client {
  seat!: Seat;
  epoch = 0;
  host = "";
  online: string[] = [];
  links = new Map<string, Link>();
  ws?: WebSocket;
  config: RTCConfiguration;
  rejected = 0;
  stale = 0;
  transfers = 0;
  started = 0;
  private ack?: (seq: number) => void;
  private seq = 0;
  constructor(config: RTCConfiguration) {
    this.config = config;
  }
  async start(mode: "create" | "resume" | Join) {
    this.started = performance.now();
    const old =
      mode === "resume" ? JSON.parse(sessionStorage.getItem("seat")!) : mode;
    const path =
      mode === "create"
        ? ""
        : "/" + old.code + (mode === "resume" ? "/resume" : "/join");
    const res = await fetch("/rooms" + path, {
      method: "POST",
      body: JSON.stringify(
        mode === "create"
          ? {}
          : mode === "resume"
            ? { resume: old.resume }
            : { invite: old.invite },
      ),
    });
    if (!res.ok) throw Error("admission");
    const seat: Seat = await res.json();
    sessionStorage.setItem(
      "seat",
      JSON.stringify({ code: seat.code, resume: seat.resume }),
    );
    this.seat = seat;
    const ws = (this.ws = new WebSocket("/rooms/" + seat.code + "/session", [
      "lab",
      seat.ticket,
    ]));
    seat.ticket = "";
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error("roster")), 3000);
      ws.onmessage = (e) => {
        const frame: Frame = JSON.parse(e.data);
        this.onSignal(frame);
        if (frame.kind === "ROSTER") {
          clearTimeout(timeout);
          resolve();
        }
      };
      ws.onclose = () => {
        clearTimeout(timeout);
        reject(Error("closed"));
      };
    });
  }
  private signal(
    kind: string,
    to = "",
    payload: unknown = null,
    epoch = this.epoch,
  ) {
    if (this.ws?.readyState === WebSocket.OPEN)
      this.ws.send(JSON.stringify({ kind, epoch, to, payload }));
  }
  claim() {
    this.signal("CLAIM");
  }
  staleClaim() {
    this.signal("CLAIM", "", null, this.epoch - 1);
  }
  private onSignal(m: Frame) {
    if (m.kind === "REJECT") {
      if (m.reason === "epoch") this.rejected++;
      return;
    }
    if (m.epoch < this.epoch) return;
    if (m.kind === "ROSTER" || m.kind === "TRANSFER") {
      if (m.epoch > this.epoch) {
        for (const l of this.links.values()) l.close();
        this.links.clear();
        this.epoch = m.epoch;
        this.host = m.host;
        if (m.kind === "TRANSFER") this.transfers++;
      }
      this.online = m.online;
      if (
        this.host !== this.seat.id &&
        m.online.includes(this.host) &&
        !this.links.has(this.host)
      ) {
        this.link(this.host, true);
        this.signal("READY", this.host);
      }
      return;
    }
    if (m.epoch !== this.epoch) return;
    if (m.kind === "READY" && this.host === this.seat.id) {
      this.link(m.from, false);
      return;
    }
    this.links.get(m.from)?.accept(m.kind, m.payload);
  }
  private link(id: string, polite: boolean) {
    this.links.get(id)?.close();
    const epoch = this.epoch;
    const link: Link = new Link(
      this.config,
      polite,
      (kind, payload) => this.signal(kind, id, payload, epoch),
      (data) => {
        let frame;
        try {
          frame = JSON.parse(data);
        } catch {
          return;
        }
        if (frame?.epoch !== this.epoch || this.links.get(id) !== link) {
          this.stale++;
          return;
        }
        if (!Number.isSafeInteger(frame.seq)) return;
        if (frame.kind === "ACTION" && this.host === this.seat.id)
          void link.send(
            JSON.stringify({ kind: "ACK", epoch, seq: frame.seq }),
          );
        if (frame.kind === "ACK" && id === this.host) this.ack?.(frame.seq);
      },
    );
    this.links.set(id, link);
  }
  async waitForOpen(n = 1) {
    const end = performance.now() + 5500;
    while (
      this.links.size !== n ||
      ![...this.links.values()].every((l) => l.open)
    ) {
      if (performance.now() > end) throw Error("channel");
      await sleep(5);
    }
    return (
      Math.max(
        ...[...this.links.values()].map((l) => l.openedAt || performance.now()),
      ) - this.started
    );
  }
  async action() {
    const seq = ++this.seq;
    const raw = JSON.stringify({
      kind: "ACTION",
      seq,
      epoch: this.epoch,
    }).padEnd(256);
    const start = performance.now();
    return new Promise<number>((resolve, reject) => {
      const fail = () => {
        clearTimeout(timer);
        this.ack = undefined;
        reject(Error("ack"));
      };
      const timer = setTimeout(fail, 1500);
      this.ack = (id) => {
        if (id === seq) {
          clearTimeout(timer);
          this.ack = undefined;
          resolve(performance.now() - start);
        }
      };
      const link = this.links.get(this.host);
      if (!link) fail();
      else
        void link.send(raw).then((ok) => {
          if (!ok) fail();
        });
    });
  }
  async reconnect() {
    for (let i = 0; i < 5; i++) {
      await sleep(delay(i));
      try {
        await this.start("resume");
        return;
      } catch {
        this.ws?.close();
      }
    }
    throw Error("resume");
  }
  close() {
    this.ws?.close();
    for (const l of this.links.values()) l.close();
  }
}
declare global {
  interface Window {
    client: Client;
    Client: typeof Client;
  }
}
window.Client = Client;
