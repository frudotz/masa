// One instance per authenticated peer, epoch and live session. A delivery
// ACK retires a retry, never a vote. Stable game action IDs still belong
// in the durable client log across process restarts.
export type Packet =
  | { epoch: number; seq: number; kind: "action"; body: string }
  | { epoch: number; seq: number; kind: "ack" };
type Send = (p: Packet) => void | Promise<void>;
type Fault =
  | 1027
  | 429
  | "start"
  | "closed"
  | "daily quota"
  | "budget unknown"
  | "relay disabled"
  | "rate"
  | "retry";
export const reasons: Record<Fault, string> = {
  1027: "Worker daily quota exhausted. Retry at 00:00 UTC.",
  429: "Server rate or quota limit. Retry later.",
  start: "Room service could not start. Retry later.",
  closed: "Relay disconnected. Reconnect to resume.",
  "daily quota": "Relay lease refused. Retry at 00:00 UTC.",
  "budget unknown": "Relay budget unavailable. Retry later.",
  "relay disabled": "Relay disabled. Choose manual connection or local play.",
  rate: "Relay rate limit reached. Reconnect to resume.",
  retry: "Relay unavailable. Retry later.",
};
export class Transport {
  mode: "checking" | "relay" | "direct" | "paused" = "checking";
  reason = "";
  private next = 0;
  private applied = 0;
  private pending = new Map<number, Packet>();
  private waiting = new Map<number, string>();
  private relay: Send;
  private direct?: Send;
  private epoch: number;
  private apply: (body: string) => void;
  constructor(epoch: number, relay: Send, apply: (body: string) => void) {
    this.epoch = epoch;
    this.relay = relay;
    this.apply = apply;
  }
  get outstanding() {
    return this.pending.size;
  }
  action(body: string) {
    if (this.mode === "paused" || this.pending.size >= 64)
      throw Error(this.reason || "backpressure");
    const p: Packet = {
      kind: "action",
      epoch: this.epoch,
      seq: ++this.next,
      body,
    };
    this.pending.set(p.seq, p);
    this.transmit(p);
  }
  // The caller may also signal an initial setup timeout via directFailed.
  bindDirect(channel: RTCDataChannel) {
    if (
      !channel.ordered ||
      channel.maxRetransmits !== null ||
      channel.maxPacketLifeTime !== null
    )
      throw Error("reliable ordered channel required");
    const send = (p: Packet) => channel.send(JSON.stringify(p));
    const ready = () => this.directReady(send);
    channel.addEventListener("open", ready);
    channel.addEventListener("close", () => {
      if (this.direct === send || this.mode === "checking") this.directFailed();
    });
    channel.addEventListener("message", (e) => {
      if (typeof e.data !== "string") return;
      try {
        const p = JSON.parse(e.data);
        if (p && typeof p === "object") this.receive(p);
      } catch {
        channel.close();
      }
    });
    if (channel.readyState === "open") ready();
  }
  directFailed() {
    this.direct = undefined;
    if (this.reason) {
      this.mode = "paused";
      return;
    }
    this.mode = "relay";
    this.resend();
  }
  // Called on reliable channel open, not merely successful ICE checking.
  directReady(send: Send) {
    this.direct = send;
    this.mode = "direct";
    this.reason = "";
    this.resend();
  }
  serverError(fault: Fault) {
    if (this.mode === "direct") return;
    this.mode = "paused";
    this.reason = reasons[fault] ?? reasons.retry;
  }
  resumeRelay() {
    if (this.mode === "direct") return;
    this.reason = "";
    this.directFailed();
  }
  private resend() {
    for (const p of this.pending.values()) this.transmit(p);
  }
  private transmit(p: Packet) {
    const send =
      this.direct ?? (this.mode === "relay" ? this.relay : undefined);
    if (!send) return;
    const failed = () => {
      if (send === this.direct) this.directFailed();
      else if (send === this.relay) this.serverError("closed");
    };
    try {
      Promise.resolve(send(p)).catch(failed);
    } catch {
      failed();
    }
  }
  receive(p: Packet) {
    if (p.epoch !== this.epoch || !Number.isSafeInteger(p.seq) || p.seq <= 0)
      return;
    if (p.kind === "ack") {
      if (p.seq <= this.next)
        for (const id of this.pending.keys())
          if (id <= p.seq) this.pending.delete(id);
      return;
    }
    if (
      p.kind !== "action" ||
      typeof p.body !== "string" ||
      p.seq > this.applied + 64
    )
      return;
    if (p.seq > this.applied && !this.waiting.has(p.seq))
      this.waiting.set(p.seq, p.body);
    while (this.waiting.has(this.applied + 1)) {
      this.apply(this.waiting.get(this.applied + 1)!);
      this.waiting.delete(++this.applied);
    }
    if (this.applied)
      this.transmit({ kind: "ack", epoch: this.epoch, seq: this.applied });
  }
}
