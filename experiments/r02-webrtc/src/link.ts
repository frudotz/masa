export const delay = (n: number) =>
  Math.min(2000, 100 * 2 ** Math.min(n, 6)) * (0.5 + Math.random() / 2);
export const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));
export const size = (s: string) => new TextEncoder().encode(s).length;
type Signal = (kind: string, payload: unknown) => void;

export class Link {
  pc: RTCPeerConnection;
  game?: RTCDataChannel;
  preview?: RTCDataChannel;
  gathered = { host: 0, relay: 0, mdns: 0, loopback: 0, complete: false };
  openedAt = 0;
  offers = 0;
  errors = 0;
  ignored = 0;
  private making = false;
  private ignore = false;
  private answering = false;
  private pending: RTCIceCandidateInit[] = [];
  private chain = Promise.resolve();
  private signal: Signal;
  private polite: boolean;
  private retry?: number;
  private attempts = 0;
  private busy = false;
  private receive: (s: string) => void;
  constructor(
    config: RTCConfiguration,
    polite: boolean,
    signal: Signal,
    receive: (s: string) => void,
  ) {
    this.polite = polite;
    this.signal = signal;
    this.receive = receive;
    const pc = (this.pc = new RTCPeerConnection(config));
    pc.onicecandidate = ({ candidate: c }) => {
      if (!c) {
        this.gathered.complete = true;
        return;
      }
      if (!c.candidate) return;
      if (c.type === "host") this.gathered.host++;
      if (c.type === "relay") this.gathered.relay++;
      const addr = c.address || c.candidate.split(" ")[4] || "";
      if (addr.endsWith(".local")) this.gathered.mdns++;
      if (addr.startsWith("127.") || addr === "::" + "1")
        this.gathered.loopback++;
      signal("ICE", c.toJSON());
    };
    pc.onnegotiationneeded = async () => {
      try {
        this.making = true;
        await pc.setLocalDescription();
        if (pc.localDescription?.type === "offer") {
          this.offers++;
          signal("OFFER", pc.localDescription);
        }
      } catch {
        this.errors++;
      } finally {
        this.making = false;
      }
    };
    pc.oniceconnectionstatechange = () => {
      if (["failed", "disconnected"].includes(pc.iceConnectionState))
        this.restart();
      if (["completed", "connected"].includes(pc.iceConnectionState)) {
        clearTimeout(this.retry);
        this.retry = undefined;
        this.attempts = 0;
      }
    };
    pc.ondatachannel = (e) => this.bind(e.channel);
    if (!polite) {
      this.bind(pc.createDataChannel("game", { ordered: true }));
      this.bind(
        pc.createDataChannel("preview", { ordered: false, maxRetransmits: 0 }),
      );
    }
  }
  private restart() {
    if (this.retry !== undefined || this.attempts >= 5) return;
    this.retry = window.setTimeout(() => {
      this.retry = undefined;
      if (this.pc.signalingState === "closed") return;
      this.pc.restartIce();
      this.restart();
    }, delay(this.attempts++));
  }
  private bind(c: RTCDataChannel) {
    if (
      c.label === "game" &&
      c.ordered &&
      c.maxRetransmits === null &&
      c.maxPacketLifeTime === null &&
      !this.game
    ) {
      this.game = c;
      const mark = () => {
        if (!this.openedAt) this.openedAt = performance.now();
      };
      c.onopen = mark;
      if (c.readyState === "open") mark();
      c.onmessage = ({ data }) => {
        if (typeof data === "string" && size(data) <= 4096) this.receive(data);
        else c.close();
      };
    } else if (
      c.label === "preview" &&
      !c.ordered &&
      c.maxRetransmits === 0 &&
      !this.preview
    ) {
      this.preview = c;
      c.onmessage = ({ data }) => {
        if (typeof data !== "string" || size(data) > 4096) c.close();
      };
    } else c.close();
  }
  get open() {
    return (
      this.game?.readyState === "open" && this.preview?.readyState === "open"
    );
  }
  async send(data: string, lossy = false) {
    const c = lossy ? this.preview : this.game;
    const length = size(data);
    if (
      !c ||
      c.readyState !== "open" ||
      length > Math.min(4096, this.pc.sctp?.maxMessageSize || 4096)
    )
      return false;
    if (!lossy && this.busy) return false;
    if (!lossy) this.busy = true;
    try {
      const deadline = performance.now() + 500;
      while (c.bufferedAmount + length > 65536) {
        if (lossy || performance.now() >= deadline || c.readyState !== "open")
          return false;
        await sleep(10);
      }
      c.send(data);
      return true;
    } catch {
      return false;
    } finally {
      if (!lossy) this.busy = false;
    }
  }
  accept(
    kind: string,
    payload: RTCSessionDescriptionInit | RTCIceCandidateInit,
  ) {
    this.chain = this.chain
      .then(async () => {
        const pc = this.pc;
        if (pc.signalingState === "closed") return;
        if (kind === "ICE") {
          if (this.ignore) return;
          const c = payload as RTCIceCandidateInit;
          if (pc.remoteDescription) await pc.addIceCandidate(c);
          else if (this.pending.length < 32) this.pending.push(c);
          return;
        }
        const description = payload as RTCSessionDescriptionInit;
        const ready =
          !this.making && (pc.signalingState === "stable" || this.answering);
        const collision = description.type === "offer" && !ready;
        this.ignore = !this.polite && collision;
        if (this.ignore) {
          this.ignored++;
          this.pending = [];
          return;
        }
        this.answering = description.type === "answer";
        try {
          await pc.setRemoteDescription(description);
        } finally {
          this.answering = false;
        }
        for (const c of this.pending.splice(0)) await pc.addIceCandidate(c);
        if (description.type === "offer") {
          await pc.setLocalDescription();
          this.signal("ANSWER", pc.localDescription);
        }
      })
      .catch(() => {
        this.errors++;
      });
  }
  async stats() {
    const report = await this.pc.getStats();
    const rows = Array.from(report.values());
    const transport = rows.find(
      (r) => r.type === "transport" && r.selectedCandidatePairId,
    );
    const nominated = rows.filter(
      (r) =>
        r.type === "candidate-pair" && r.nominated && r.state === "succeeded",
    );
    const pair = transport
      ? report.get(transport.selectedCandidatePairId)
      : nominated.length === 1
        ? nominated[0]
        : undefined;
    return {
      selection: transport
        ? "transport"
        : pair
          ? "unique-nominated"
          : "missing",
      local: report.get(pair?.localCandidateId)?.candidateType ?? null,
      remote: report.get(pair?.remoteCandidateId)?.candidateType ?? null,
      sent: pair?.bytesSent ?? null,
      received: pair?.bytesReceived ?? null,
    };
  }
  close() {
    clearTimeout(this.retry);
    this.pc.close();
  }
}
