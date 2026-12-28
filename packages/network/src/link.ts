import type { Candidate, Clock, Signal } from '@masa/lobby';
import { PACKET_BYTES } from './packet';

/**
 * Candidates wait for the end of gathering, but not longer than this, and travel in one message:
 * each message counts against the seat's share of the room. A STUN answer normally comes sooner.
 */
const BATCH_MS = 500;
const MAX_CANDIDATES = 40;
/** A dead path often comes back by itself. The guest restarts ICE early in this time. */
const RESTART_MS = 1_500;
export const RECOVER_MS = 5_000;
const HIGH_WATER = 65_536;
const QUEUE_BYTES = 2 * 1_048_576;

/** Asks over the link itself whether the other page still has it. That costs no signaling. */
const PROBE_MS = 1_000;
const PING = 1;
const PONG = 2;

const TAG = /^a=x-masa:([\w-]{1,40})\.(\d{1,6})\r?\n/m;
export type Tag = { readonly id: string; readonly round: number };

/** Names the link and the offer that a description belongs to. SDP itself cannot tell. */
export const withTag = (sdp: string, { id, round }: Tag): string =>
  `${sdp}a=x-masa:${id}.${round}\r\n`;
export function readTag(sdp: string): Tag | null {
  const match = TAG.exec(sdp);
  if (!match) return null;
  const [, id, round] = match;
  return { id: id!, round: Number(round) };
}

export type Rtc = {
  readonly RTCPeerConnection: typeof RTCPeerConnection;
  readonly iceServers: readonly RTCIceServer[];
};
type LinkEvents = {
  signal(signal: Signal): void;
  opened(): void;
  packet(packet: Uint8Array): void;
  /** What was sent is on its way, so there is room for more. */
  drained(): void;
  /** Once, also when setup failed. `unknown`: the page on the other side does not have it. */
  closed(unknown: boolean): void;
};

/**
 * One RTCPeerConnection. Roles are fixed: the guest makes every offer and the hub only answers, so
 * two offers can never cross. A link that fails for good is replaced by one with a new id.
 */
export class Link {
  open = false;
  /** ICE lost the path and may still find another one. */
  interrupted = false;
  round = 0;
  private readonly peer: RTCPeerConnection;
  private readonly channel: RTCDataChannel;
  private work: Promise<unknown> = Promise.resolve();
  private candidates: Candidate[] = [];
  private cancelBatch: (() => void) | null = null;
  private cancelRestart = () => {};
  private cancelRecover = () => {};
  private cancelProbe = () => {};
  private readonly queue: Uint8Array<ArrayBuffer>[] = [];
  private queued = 0;
  private over = false;

  constructor(
    readonly id: string,
    private readonly role: 'guest' | 'hub',
    rtc: Rtc,
    private readonly clock: Clock,
    private readonly on: LinkEvents,
  ) {
    const peer = (this.peer = new rtc.RTCPeerConnection({
      iceServers: [...rtc.iceServers],
    }));
    const channel = (this.channel = peer.createDataChannel('game', {
      negotiated: true,
      id: 0,
      ordered: true,
    }));
    channel.binaryType = 'arraybuffer';
    channel.bufferedAmountLowThreshold = HIGH_WATER / 2;
    channel.onbufferedamountlow = () => {
      this.drain();
      if (this.hasRoom) this.on.drained();
    };
    channel.onopen = () => {
      this.open = true;
      this.on.opened();
    };
    channel.onclose = () => this.close();
    channel.onmessage = ({ data }) => {
      if (!(data instanceof ArrayBuffer) || data.byteLength > PACKET_BYTES)
        return this.close();
      this.cancelProbe();
      const packet = new Uint8Array(data);
      // A real packet is never this short.
      if (packet.length > 1) this.on.packet(packet);
      else if (packet[0] === PING) this.send(new Uint8Array([PONG]));
    };
    peer.onicecandidate = ({ candidate }) => this.gather(candidate);
    peer.onconnectionstatechange = () => this.changed();
    if (role === 'guest') this.offer(false);
  }

  /** Closes the link unless the other side answers soon. */
  probe(): void {
    if (!this.send(new Uint8Array([PING]))) return;
    this.cancelProbe();
    this.cancelProbe = this.clock.after(PROBE_MS, () => this.close(true));
  }

  /** Looks for a new path. */
  restart(): void {
    if (this.role === 'guest') this.offer(true);
  }

  /** Nothing waits here. If not, `drained` follows. */
  get hasRoom(): boolean {
    return (
      this.open &&
      this.queue.length === 0 &&
      this.channel.bufferedAmount < HIGH_WATER
    );
  }

  get stuck(): boolean {
    return !this.open && this.peer.connectionState === 'new';
  }

  /** The caller has checked the tag of a description. */
  accept(signal: Signal, round: number): void {
    this.run(async () => {
      if (signal.type === 'candidates') {
        for (const candidate of signal.candidates)
          // A candidate this browser cannot use is no reason to drop the others.
          await this.peer.addIceCandidate(candidate).catch(() => undefined);
        return;
      }
      const sdp = signal.sdp.replace(TAG, '');
      await this.peer.setRemoteDescription({ type: signal.kind, sdp });
      if (signal.kind === 'answer') return;
      this.round = round;
      await this.peer.setLocalDescription();
      this.describe('answer');
    });
  }

  /** False if the link is closed. Delivery is not confirmed: a new link starts with a sync. */
  send(packet: Uint8Array<ArrayBuffer>): boolean {
    if (!this.open) return false;
    this.queue.push(packet);
    this.queued += packet.length;
    // The other side stopped reading. After a new link it gets the state once, not this queue.
    if (this.queued > QUEUE_BYTES) this.close();
    else this.drain();
    return this.open;
  }

  close(unknown = false): void {
    if (this.over) return;
    this.over = true;
    this.open = false;
    this.cancelBatch?.();
    this.cancelRestart();
    this.cancelRecover();
    this.cancelProbe();
    this.peer.onicecandidate = null;
    this.peer.onconnectionstatechange = null;
    this.peer.close();
    this.on.closed(unknown);
  }

  private run(step: () => Promise<void>): void {
    this.work = this.work.then(async () => {
      if (this.over) return;
      try {
        await step();
      } catch {
        this.close();
      }
    });
  }

  private offer(iceRestart: boolean): void {
    this.run(async () => {
      this.round++;
      const offer = await this.peer.createOffer({ iceRestart });
      await this.peer.setLocalDescription(offer);
      this.describe('offer');
    });
  }

  private describe(kind: 'offer' | 'answer'): void {
    const sdp = this.peer.localDescription?.sdp;
    if (this.over || !sdp) return;
    const { id, round } = this;
    this.on.signal({
      type: 'description',
      kind,
      sdp: withTag(sdp, { id, round }),
    });
  }

  private gather(candidate: RTCIceCandidate | null): void {
    if (candidate) {
      const { sdpMid, sdpMLineIndex } = candidate;
      this.candidates.push({
        candidate: candidate.candidate,
        sdpMid,
        sdpMLineIndex,
      });
    }
    const flush = () => {
      this.cancelBatch?.();
      this.cancelBatch = null;
      if (this.candidates.length === 0) return;
      const candidates = this.candidates.splice(0);
      this.on.signal({ type: 'candidates', candidates });
    };
    if (!candidate || this.candidates.length >= MAX_CANDIDATES) flush();
    else this.cancelBatch ??= this.clock.after(BATCH_MS, flush);
  }

  private changed(): void {
    const { connectionState: state } = this.peer;
    if (state === 'closed') return this.close();
    if (state === 'connected') {
      this.interrupted = false;
      this.cancelRestart();
      this.cancelRecover();
      return;
    }
    if (state !== 'failed' && state !== 'disconnected') return;
    if (!this.open) {
      if (state === 'failed') this.close();
      return;
    }
    if (this.interrupted) return;
    this.interrupted = true;
    this.cancelRestart = this.clock.after(
      state === 'failed' ? 0 : RESTART_MS,
      () => this.restart(),
    );
    this.cancelRecover = this.clock.after(RECOVER_MS, () => this.close());
  }

  private drain(): void {
    try {
      while (
        this.queue.length > 0 &&
        this.channel.bufferedAmount < HIGH_WATER
      ) {
        const packet = this.queue.shift()!;
        this.queued -= packet.length;
        this.channel.send(packet);
      }
    } catch {
      this.close();
    }
  }
}
