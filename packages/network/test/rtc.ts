import { bytesToHex } from '@masa/game-engine';
import type { Command, Failure, RoomView, Roster, Signal } from '@masa/lobby';
import { encodeRelay, parseRelay, RELAY_BROADCAST } from '@masa/protocol';
import { FakeClock } from '../../lobby/test/clock';
import { Transport } from '../src/transport';
import type { Item } from '../src/packet';
import type { Rtc } from '../src/index';

/** Just enough of WebRTC: two peers that have exchanged an offer and its answer get connected. */
export class FakeRtc {
  /** False: like a NAT that lets nothing through. */
  works = true;
  /** False: the other side does not read. */
  drains = true;
  readonly peers: FakePeer[] = [];
  readonly port: Rtc = {
    iceServers: [],
    RTCPeerConnection: ((net: FakeRtc) =>
      class extends FakePeer {
        constructor() {
          super(net);
          net.peers.push(this);
        }
      })(this) as unknown as typeof RTCPeerConnection,
  };
  get live(): FakePeer[] {
    return this.peers.filter((peer) => peer.connectionState !== 'closed');
  }
}
let ids = 0;

class FakeChannel {
  readyState = 'connecting';
  bufferedAmount = 0;
  bufferedAmountLowThreshold = 0;
  binaryType = '';
  largest = 0;
  /** Every byte that went into this channel. */
  readonly sent: Uint8Array[] = [];
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onbufferedamountlow: (() => void) | null = null;
  other: FakeChannel | null = null;
  constructor(private readonly net: FakeRtc) {}
  open(other: FakeChannel): void {
    this.other = other;
    if (this.readyState === 'open') return;
    this.readyState = 'open';
    this.onopen?.();
  }
  send(data: Uint8Array): void {
    if (this.readyState !== 'open') throw new Error('Not open');
    this.bufferedAmount += data.length;
    this.largest = Math.max(this.largest, this.bufferedAmount);
    if (!this.net.drains) return;
    this.sent.push(data.slice());
    const copy = data.slice().buffer;
    queueMicrotask(() => {
      this.bufferedAmount -= data.length;
      if (this.other?.readyState === 'open')
        this.other.onmessage?.({ data: copy });
      if (this.bufferedAmount <= this.bufferedAmountLowThreshold)
        this.onbufferedamountlow?.();
    });
  }
}

class FakePeer {
  connectionState = 'new';
  localDescription: { type: string; sdp: string } | null = null;
  readonly channel: FakeChannel;
  readonly id = 'peer' + ++ids;
  restarts = 0;
  onicecandidate: ((event: { candidate: object | null }) => void) | null = null;
  onconnectionstatechange: (() => void) | null = null;
  private remote = '';
  constructor(private readonly net: FakeRtc) {
    this.channel = new FakeChannel(net);
  }
  createDataChannel() {
    return this.channel;
  }
  async createOffer({ iceRestart }: { iceRestart: boolean }) {
    if (iceRestart) this.restarts++;
    return { type: 'offer', sdp: `v=0\r\ns=${this.id}\r\n` };
  }
  async setLocalDescription(description?: { type: string; sdp: string }) {
    this.localDescription = description ?? {
      type: 'answer',
      sdp: `v=0\r\ns=${this.id}\r\n`,
    };
    for (const index of [0, 1])
      this.onicecandidate?.({
        candidate: {
          candidate: 'candidate:fake',
          sdpMid: '0',
          sdpMLineIndex: index,
        },
      });
  }
  async setRemoteDescription({ type, sdp }: { type: string; sdp: string }) {
    this.remote = /s=(\w+)/.exec(sdp)![1]!;
    if (type !== 'answer') return;
    const other = this.net.peers.find(({ id }) => id === this.remote)!;
    if (!this.net.works || other.connectionState === 'closed') return;
    for (const [one, two] of [
      [this, other],
      [other, this],
    ] as const) {
      one.become('connected');
      one.channel.open(two.channel);
    }
  }
  async addIceCandidate() {}
  become(state: string): void {
    this.connectionState = state;
    this.onconnectionstatechange?.();
  }
  close(): void {
    this.connectionState = 'closed';
    this.channel.readyState = 'closed';
    this.channel.other = null;
  }
}

type Seat = {
  readonly transport: Transport;
  /** Everything that came in, as text. */
  readonly got: string[];
  readonly links: string[];
  readonly room: FakePort;
};
class FakePort {
  open = true;
  delay = 0;
  view: RoomView | null = null;
  roster: Roster | null = null;
  relayKeys: CryptoKeyPair | null = null;
  constructor(
    readonly send: (message: Command | Uint8Array<ArrayBuffer>) => boolean,
  ) {}
}

/** A hub and its guests with a room service that forwards as the real one does. */
export class Star {
  readonly clock = new FakeClock();
  readonly rtc = new FakeRtc();
  readonly seats: Seat[] = [];
  readonly signals: { from: number; to: number; signal: Signal }[] = [];
  readonly frames: { from: number; to: number; bytes: number }[] = [];
  /** Refuses the next frames with this. */
  failure: Failure | null = null;

  static async of(
    size: number,
    { direct = true, relay = true, works = true } = {},
  ): Promise<Star> {
    const star = new Star();
    star.rtc.works = works;
    const members: Roster['body']['members'][number][] = [];
    for (let seat = 0; seat < size; seat++) {
      star.add(seat, direct, relay);
      members.push(await star.newKeys(seat));
    }
    for (const seat of star.seats.keys()) star.show(seat, members);
    await star.idle();
    return star;
  }

  add(seat: number, direct = true, relay = true): void {
    const room = new FakePort((message) => this.route(seat, message));
    const got: string[] = [];
    const links: string[] = [];
    const transport = new Transport({
      room,
      rtc: direct ? this.rtc.port : null,
      relay,
      clock: this.clock,
      on: {
        linked: (other) => links.push(`+${other}`),
        unlinked: (other) => links.push(`-${other}`),
        items: (from, items) =>
          got.push(...items.map((item) => `${from}:${text(item)}`)),
        changed: () => {},
      },
    });
    this.seats[seat] = { transport, got, links, room };
  }
  private async newKeys(seat: number) {
    const keys = (await crypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      ['deriveBits'],
    )) as CryptoKeyPair;
    this.seats[seat]!.room.relayKeys = keys;
    const raw = await crypto.subtle.exportKey('raw', keys.publicKey);
    return {
      seat,
      sessionGeneration: 1,
      signingKey: '',
      connectionGeneration: 1,
      relayKey: bytesToHex(new Uint8Array(raw)),
    };
  }
  /** Shows the room's state to one seat, or a change of it to all. */
  show(seat: number, members: Roster['body']['members']): void {
    const { room, transport } = this.seats[seat]!;
    room.roster = { body: { kind: 'ROSTER', room: 'ROOM', members }, sig: '' };
    room.view = {
      type: 'room',
      now: 0,
      room: 'ROOM',
      roomKey: '',
      you: seat,
      owner: 0,
      hub: 0,
      locked: false,
      relay: 'on',
      seats: members.map((member) => ({
        seat: member.seat,
        name: '',
        connection: member.connectionGeneration,
        online: true,
      })),
      match: {
        id: 'MATCH',
        start: null,
        epoch: null,
        away: [],
        removal: null,
        ended: null,
      },
    };
    transport.update();
  }
  change(work: (view: RoomView, seat: number) => RoomView): void {
    for (const [seat, { room, transport }] of this.seats.entries()) {
      room.view = work(room.view!, seat);
      transport.update();
    }
  }
  /** The page of a seat starts again, with a new connection to the room. */
  async reload(seat: number): Promise<void> {
    const { room, transport } = this.seats[seat]!;
    const direct = transport['options'].rtc !== null;
    transport.close();
    const connections = room.roster!.body.members.map((member) => member);
    this.add(seat, direct);
    const fresh = await this.newKeys(seat);
    const connectionGeneration = connections[seat]!.connectionGeneration + 1;
    connections[seat] = { ...fresh, connectionGeneration };
    for (const other of this.seats.keys()) this.show(other, connections);
    await this.idle();
  }

  private route(from: number, message: Command | Uint8Array): boolean {
    if (!this.seats[from]!.room.open) return false;
    if (message instanceof Uint8Array) {
      const frame = parseRelay(message)!;
      this.frames.push({ from, to: frame.to, bytes: message.length });
      if (this.failure) {
        const { failure } = this;
        queueMicrotask(() => this.seats[from]!.transport.failed(failure));
        return true;
      }
      const targets =
        frame.to === RELAY_BROADCAST
          ? [...this.seats.keys()].filter((seat) => seat !== from)
          : [frame.to];
      targets.forEach((seat, index) => {
        const records = [frame.records[index]!];
        const bytes = encodeRelay({ ...frame, from, records });
        queueMicrotask(() => this.seats[seat]!.transport.frame(bytes));
      });
    } else if ('to' in message) {
      const { to, ...signal } = message;
      this.signals.push({ from, to, signal });
      if (this.seats[to]!.room.open)
        queueMicrotask(() => this.seats[to]!.transport.signal(from, signal));
    }
    return true;
  }

  send(from: number, to: readonly number[], value: string): void {
    this.seats[from]!.transport.send(
      new Map(to.map((seat) => [seat, [item(value)]])),
    );
  }
  paths(): string[] {
    const [hub, ...guests] = this.seats;
    return [
      ...guests.map((_, index) => hub!.transport.path(index + 1)),
      ...guests.map(({ transport }) => transport.path(0)),
    ];
  }
  /** Waits until no transport and no link has work left, however long WebCrypto takes. */
  async idle(): Promise<void> {
    const work = () => [
      this.signals.length,
      this.frames.length,
      ...this.seats.flatMap(({ transport }) => [
        transport['sealing'],
        transport['opening'],
        ...[...transport['peers'].values()].map(({ link }) => link?.['work']),
      ]),
    ];
    for (let last: unknown[] = []; ;) {
      const now = work();
      if (now.length === last.length && now.every((x, i) => x === last[i]))
        return;
      last = now;
      await Promise.all(now);
      // Lets everything run that is due, such as the delivery of a frame.
      await new Promise((resolve) => setImmediate(resolve));
    }
  }
}
export const item = (value: string): Item => new TextEncoder().encode(value);
const text = (value: Item) => new TextDecoder().decode(value);
