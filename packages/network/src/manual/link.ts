import { systemClock } from '@masa/lobby';
import type { Clock } from '@masa/lobby';
import { STUN } from '../session';
import { ITEM_BYTES, PACKET_BYTES, Parts, pack, unpack } from '../packet';
import type { Item } from '../packet';
import type { Source } from '../match';
import { CodecError, decode, encode, hex } from './codec';

const GATHER_MS = 12_000;
const CONNECT_MS = 20_000;
const RECOVER_MS = 30_000;
const EXCHANGE_SECONDS = 15 * 60;
const HIGH_WATER = 65_536;
const QUEUE_LIMIT = 2 * 1_048_576;

export type ManualLinkState =
  | 'preparing'
  | 'awaiting-answer'
  | 'awaiting-confirmation'
  | 'connecting'
  | 'connected'
  | 'interrupted'
  | 'ended';

type ExchangeCode = ReturnType<typeof decode>;
export type ManualErrorCode =
  | ConstructorParameters<typeof CodecError>[0]
  | 'own-code'
  | 'foreign-code'
  | 'expected-offer'
  | 'expected-answer'
  | 'code-used'
  | 'code-expired'
  | 'gathering-timeout'
  | 'connection-timeout'
  | 'browser-rejected'
  | 'connection-lost'
  | 'invalid-message'
  | 'invalid-state'
  | 'closed'
  | 'start-failed'
  | 'start-timeout';

export class ManualError extends Error {
  constructor(readonly code: ManualErrorCode) {
    super(code);
  }
}

type LinkOptions = {
  readonly stun?: boolean;
  readonly clock?: Clock;
  readonly rtc?: typeof RTCPeerConnection;
};

type Events = {
  changed(): void;
  items(items: readonly Item[]): void;
};

const nowSeconds = (clock: Clock) => Math.floor(clock.now() / 1000);
const issued = new Set<string>();
const redeemed = new Map<string, number>();

function readCode(text: string): ExchangeCode {
  try {
    return decode(text);
  } catch (error) {
    throw new ManualError(
      error instanceof CodecError ? error.code : 'invalid-code',
    );
  }
}

export function manualInvite(text: string, clock = systemClock): ExchangeCode {
  const invite = readCode(text);
  if (issued.has(invite.session)) throw new ManualError('own-code');
  if (invite.description.type !== 'offer')
    throw new ManualError('expected-offer');
  const now = nowSeconds(clock);
  for (const [id, expires] of redeemed) if (expires <= now) redeemed.delete(id);
  if (invite.expires <= now || invite.expires > now + EXCHANGE_SECONDS * 2)
    throw new ManualError('code-expired');
  if (redeemed.has(invite.session)) throw new ManualError('code-used');
  redeemed.set(invite.session, invite.expires);
  return invite;
}

/** No answer came of it, so the same invitation may be tried again. */
export function releaseInvite(invite: ExchangeCode): void {
  redeemed.delete(invite.session);
}

export class ManualLink {
  private readonly peer: RTCPeerConnection;
  private readonly channel: RTCDataChannel;
  private readonly clock: Clock;
  private readonly session: string;
  private readonly expires: number;
  private readonly parts = new Parts();
  private readonly queue: Item[] = [];
  private readonly host: boolean;
  private candidates: RTCIceCandidateInit[] = [];
  private source: Source | null = null;
  private queued = 0;
  private cancelDeadline = () => {};
  private cancelGather: (() => void) | null = null;

  state: ManualLinkState = 'preparing';
  error: ManualErrorCode | null = null;

  constructor(
    options: LinkOptions,
    private readonly on: Events,
    invitation?: ExchangeCode,
  ) {
    this.clock = options.clock ?? systemClock;
    this.host = invitation === undefined;
    const Rtc = options.rtc ?? RTCPeerConnection;
    try {
      this.peer = new Rtc({ iceServers: options.stun ? [...STUN] : [] });
    } catch {
      throw new ManualError('browser-rejected');
    }
    this.session =
      invitation?.session ?? hex(crypto.getRandomValues(new Uint8Array(16)));
    this.expires =
      invitation?.expires ?? nowSeconds(this.clock) + EXCHANGE_SECONDS;
    try {
      this.channel = this.peer.createDataChannel('game', {
        negotiated: true,
        id: 0,
        ordered: true,
      });
    } catch {
      this.peer.close();
      throw new ManualError('browser-rejected');
    }
    this.channel.binaryType = 'arraybuffer';
    this.channel.bufferedAmountLowThreshold = HIGH_WATER / 2;
    this.channel.onopen = () => this.check();
    this.channel.onclose = () => this.close('connection-lost');
    this.channel.onerror = () => this.close('connection-lost');
    this.channel.onbufferedamountlow = () => this.drain();
    this.channel.onmessage = ({ data }) => {
      if (!(data instanceof ArrayBuffer) || data.byteLength > PACKET_BYTES)
        return this.close('invalid-message');
      const items = unpack(new Uint8Array(data));
      if (!items?.length) return this.close('invalid-message');
      const whole = this.parts.take(items);
      if (whole.length) this.on.items(whole);
    };
    this.peer.oniceconnectionstatechange = () => this.check();
    this.peer.onconnectionstatechange = () => this.check();
  }

  async create(invitation?: ExchangeCode): Promise<string> {
    try {
      if (invitation) {
        this.candidates = invitation.candidates;
        await this.peer.setRemoteDescription(invitation.pendingOffer);
      }
      const description = this.host
        ? await this.peer.createOffer()
        : await this.peer.createAnswer();
      await this.peer.setLocalDescription(description);
      await this.gather();
      if (this.error) throw new ManualError(this.error);
      const local = this.peer.localDescription;
      if (!local) throw new ManualError('browser-rejected');
      const code = encode(local, this.session, this.expires);
      if (this.host) {
        issued.add(this.session);
        this.clock.after(EXCHANGE_SECONDS * 1000, () =>
          issued.delete(this.session),
        );
      }
      this.state = this.host ? 'awaiting-answer' : 'awaiting-confirmation';
      this.deadline(this.expires * 1000 - this.clock.now(), 'code-expired');
      this.check();
      if (this.error) throw new ManualError(this.error);
      this.on.changed();
      return code;
    } catch (error) {
      throw this.failure(error);
    }
  }

  async accept(text: string): Promise<void> {
    const answer = readCode(text);
    if (answer.description.type !== 'answer')
      throw new ManualError(
        issued.has(answer.session) ? 'own-code' : 'expected-answer',
      );
    if (answer.session !== this.session || answer.expires !== this.expires)
      throw new ManualError('foreign-code');
    if (this.expires <= nowSeconds(this.clock))
      throw new ManualError('code-expired');
    if (this.state !== 'awaiting-answer') throw new ManualError('code-used');
    // The guest still has to hear of this, so only the end of the invitation limits the wait.
    this.state = 'connecting';
    this.on.changed();
    try {
      await this.peer.setRemoteDescription(answer.description);
      if (this.error) throw new ManualError(this.error);
    } catch (error) {
      throw this.failure(error);
    }
  }

  async confirmAnswerEntered(): Promise<void> {
    if (!this.host && this.state === 'connected') return;
    if (this.state !== 'awaiting-confirmation')
      throw new ManualError(this.error ?? 'invalid-state');
    if (this.expires <= nowSeconds(this.clock))
      throw new ManualError('code-expired');
    const candidates = this.candidates;
    this.candidates = [];
    this.state = 'connecting';
    this.deadline(CONNECT_MS, 'connection-timeout');
    this.on.changed();
    try {
      for (const candidate of candidates)
        await this.peer.addIceCandidate(candidate);
      if (this.error) throw new ManualError(this.error);
    } catch (error) {
      throw this.failure(error);
    }
  }

  send(items: readonly Item[]): void {
    if (this.state !== 'connected' && this.state !== 'interrupted') return;
    try {
      for (const packet of pack(items, this.packetLimit())) {
        this.queue.push(packet);
        this.queued += packet.length;
      }
      if (this.queued > QUEUE_LIMIT) return this.close('connection-lost');
      this.drain();
    } catch {
      this.close('invalid-message');
    }
  }

  later(source: Source): void {
    this.source = source;
    this.drain();
  }

  close(error: ManualErrorCode = 'closed'): void {
    if (this.state === 'ended') return;
    this.state = 'ended';
    this.error = error;
    this.cancelDeadline();
    this.cancelGather?.();
    this.candidates = [];
    this.queue.length = 0;
    this.queued = 0;
    this.source = null;
    this.channel.close();
    this.peer.close();
    this.on.changed();
  }

  private deadline(ms: number, error: ManualErrorCode): void {
    this.cancelDeadline();
    this.cancelDeadline = this.clock.after(Math.max(0, ms), () =>
      this.close(error),
    );
  }

  private check(): void {
    if (this.state === 'ended') return;
    const ice = this.peer.iceConnectionState;
    const connection = this.peer.connectionState;
    if (ice === 'failed' || connection === 'failed' || connection === 'closed')
      return this.close(
        this.state === 'connected' || this.state === 'interrupted'
          ? 'connection-lost'
          : 'connection-timeout',
      );
    if (
      (ice === 'disconnected' || connection === 'disconnected') &&
      this.state === 'connected'
    ) {
      this.state = 'interrupted';
      this.deadline(RECOVER_MS, 'connection-lost');
      this.on.changed();
      return;
    }
    if (
      this.state !== 'preparing' &&
      this.state !== 'connected' &&
      ice !== 'disconnected' &&
      connection !== 'disconnected' &&
      this.channel.readyState === 'open'
    ) {
      this.state = 'connected';
      this.cancelDeadline();
      this.candidates = [];
      this.on.changed();
      this.drain();
    }
  }

  private gather(): Promise<void> {
    return new Promise((resolve, reject) => {
      const finish = (error?: ManualErrorCode) => {
        cancel();
        this.cancelGather = null;
        this.peer.removeEventListener('icegatheringstatechange', check);
        if (error) reject(new ManualError(error));
        else resolve();
      };
      const check = () => {
        if (this.error) finish(this.error);
        else if (this.peer.iceGatheringState === 'complete') finish();
      };
      const cancel = this.clock.after(GATHER_MS, () =>
        finish('gathering-timeout'),
      );
      this.cancelGather = () => finish(this.error ?? 'closed');
      this.peer.addEventListener('icegatheringstatechange', check);
      check();
    });
  }

  private failure(error: unknown): ManualError {
    const failure =
      error instanceof ManualError
        ? error
        : new ManualError(
            error instanceof CodecError
              ? error.code
              : (this.error ?? 'browser-rejected'),
          );
    this.close(failure.code);
    return failure;
  }

  private packetLimit(): number {
    return Math.min(
      this.peer.sctp?.maxMessageSize || PACKET_BYTES,
      PACKET_BYTES,
    );
  }

  private drain(): void {
    if (this.state !== 'connected') return;
    try {
      while (this.channel.bufferedAmount < HIGH_WATER) {
        const packet = this.queue.shift();
        if (packet) {
          this.queued -= packet.length;
          this.channel.send(packet);
        } else {
          const items = this.source?.(ITEM_BYTES);
          if (!items?.length) {
            this.source = null;
            break;
          }
          for (const next of pack(items, this.packetLimit())) {
            this.queue.push(next);
            this.queued += next.length;
          }
        }
      }
    } catch {
      this.close('connection-lost');
    }
  }
}
