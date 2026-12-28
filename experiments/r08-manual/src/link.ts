import { CodecError, decode, encode, hex } from "./codec.ts";

export type GameMessage = "turn" | "move" | "finish" | "ack";
const MESSAGES = new Set(["turn", "move", "finish", "ack"]);
const GATHER_LIMIT_MS = 12000;

export class FlowError extends Error {}

export function publicError(error: unknown) {
  return error instanceof CodecError || error instanceof FlowError
    ? error.message
    : "browser-rejected";
}

async function gathered(pc: RTCPeerConnection) {
  if (pc.iceGatheringState === "complete") return;
  await new Promise<void>((resolve, reject) => {
    const finish = (error?: FlowError) => {
      clearTimeout(timer);
      pc.removeEventListener("icegatheringstatechange", check);
      if (error) reject(error);
      else resolve();
    };
    const check = () => {
      if (pc.iceGatheringState === "complete") finish();
    };
    const timer = window.setTimeout(
      () => finish(new FlowError("gathering-timeout")),
      GATHER_LIMIT_MS,
    );
    pc.addEventListener("icegatheringstatechange", check);
    check();
  });
}

export class ManualLink {
  readonly peer: RTCPeerConnection;
  private channel?: RTCDataChannel;
  private accepted = false;
  readonly session: string;
  localCandidates: string[] = [];
  gatheredCount = 0;
  codeAt = 0;
  applyAt = 0;
  readonly ice = [{ state: "new", at: Date.now() }];

  constructor(
    stun: boolean,
    session: string,
    onChange: () => void,
    onMessage: (message: GameMessage) => void,
  ) {
    this.session = session;
    this.peer = new RTCPeerConnection({
      iceServers: stun ? [{ urls: "stun:stun.cloudflare.com:3478" }] : [],
    });
    this.peer.addEventListener("icecandidate", ({ candidate }) => {
      if (candidate?.candidate) this.gatheredCount++;
    });
    this.peer.addEventListener("iceconnectionstatechange", () => {
      this.ice.push({ state: this.peer.iceConnectionState, at: Date.now() });
      onChange();
    });
    this.peer.addEventListener("connectionstatechange", onChange);
    const bind = (channel: RTCDataChannel) => {
      if (
        this.channel ||
        channel.label !== "game" ||
        !channel.ordered ||
        channel.maxPacketLifeTime !== null ||
        channel.maxRetransmits !== null
      ) {
        channel.close();
        return;
      }
      this.channel = channel;
      channel.addEventListener("open", onChange);
      channel.addEventListener("close", onChange);
      channel.addEventListener("message", ({ data }) => {
        if (typeof data === "string" && MESSAGES.has(data))
          onMessage(data as GameMessage);
      });
      onChange();
    };
    if (session)
      this.peer.addEventListener("datachannel", ({ channel }) => bind(channel));
    else {
      this.session = hex(crypto.getRandomValues(new Uint8Array(16)));
      bind(this.peer.createDataChannel("game", { ordered: true }));
    }
  }

  async create(remote?: RTCSessionDescriptionInit) {
    if (remote) await this.peer.setRemoteDescription(remote);
    const description = remote
      ? await this.peer.createAnswer()
      : await this.peer.createOffer();
    await this.peer.setLocalDescription(description);
    await gathered(this.peer);
    if (!this.peer.localDescription) throw new FlowError("missing-description");
    const code = encode(this.peer.localDescription, this.session);
    this.localCandidates = decode(code).candidates;
    this.codeAt = Date.now();
    return code;
  }

  async apply(answer: ReturnType<typeof decode>) {
    if (answer.description.type !== "answer")
      throw new FlowError("both-created");
    if (answer.session !== this.session) throw new FlowError("wrong-session");
    if (this.accepted) throw new FlowError("code-used");
    this.accepted = true;
    this.applyAt = Date.now();
    try {
      await this.peer.setRemoteDescription(answer.description);
    } catch {
      this.accepted = false;
      throw new FlowError("browser-rejected");
    }
  }

  get open() {
    return this.channel?.readyState === "open";
  }
  send(message: GameMessage) {
    if (!this.open) return false;
    this.channel?.send(message);
    return true;
  }
  close() {
    this.peer.close();
  }
}
