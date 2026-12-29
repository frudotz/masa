import type {
  Clock,
  Command,
  Failure,
  RoomView,
  Roster,
  Signal,
} from '@masa/lobby';
import { isUsedUp } from '@masa/lobby';
import {
  encodeRelay,
  idleRelay,
  parseRelay,
  RELAY_BROADCAST,
  relayPayloadLimit,
} from '@masa/protocol';
import { Link, readTag } from './link';
import type { Rtc } from './link';
import type { Source } from './match';
import { ITEM_BYTES, pack, PACKET_BYTES, Parts, unpack } from './packet';
import type { Item } from './packet';
import { relayCipher } from './relay';
import type { RelayCipher } from './relay';

/** ADR-0006: the relay starts only after direct setup has had this long. */
export const DIRECT_MS = 10_000;
/** While the relay carries a seat, direct is tried again this often, each time after a longer wait. */
const REDIAL = { first: 30_000, tries: 3 };
/**
 * After a direct link is lost. If the hub's page was reloaded, the room says so in this time, and an
 * offer to the old page would be wasted.
 */
const REPLACE_MS = 1_000;
/** A refused relay frame is lost. The state is sent again after this. */
const REPEAT = { ms: 1_000, tries: 3 };
/**
 * Frames of `later` in one minute, for all seats together. The room client sends 120 messages in
 * that time, so a match keeps 80 whatever a guest asks for.
 */
const LATER = { limit: 40, ms: 60_000 };
/** What may wait for the relay, for one seat. With more it gets the state once instead. */
const QUEUE_BYTES = 2 * ITEM_BYTES;
/** New links and ICE restarts that the hub answers for one guest. Each answer costs two messages. */
const OFFERS = { limit: 10, ms: 60_000 };

export type Path = 'direct' | 'relay' | 'connecting' | 'down';
/** Why there is no relay for a seat that has no direct link either. */
export type Obstacle =
  | { readonly reason: 'relay-off' | 'peer-offline' | 'room-offline' }
  /** `used-up`: this room may not use the relay again, a new one may. */
  | { readonly reason: 'quota' | 'used-up'; readonly resetAt: number };

/** What the transport needs from the room client. */
export interface RoomPort {
  readonly open: boolean;
  readonly view: RoomView | null;
  readonly roster: Roster | null;
  readonly relayKeys: CryptoKeyPair | null;
  /** How long the next message would have to wait, in milliseconds. */
  readonly delay: number;
  sendIdle?(bytes: Item): boolean;
  send(message: Command | Uint8Array<ArrayBuffer>): boolean;
}
export type TransportOptions = {
  readonly room: RoomPort;
  /** Null switches direct links off, so that everything takes the relay. */
  readonly rtc: Rtc | null;
  /** The player's own choice. False never uses the relay. */
  readonly relay: boolean;
  readonly clock: Clock;
  readonly on: {
    /** Messages sent before this may be lost. Called again after each change of path. */
    linked(seat: number): void;
    unlinked(seat: number): void;
    items(seat: number, items: readonly Item[]): void;
    changed(): void;
  };
};

type Peer = {
  readonly seat: number;
  link: Link | null;
  /** The last description belonged to `link`, so the candidates after it do too. */
  current: boolean;
  /** Direct had its chance. */
  relay: boolean;
  /** A new link follows within `REPLACE_MS`. */
  soon: boolean;
  path: Path;
  /** Relay keys and epoch of the last announcement. */
  ident: string;
  /** Connection of the hub that was called last. */
  dialled: number;
  redials: number;
  /** Of a long item that is still coming in over this path. */
  parts: Parts;
  /** Waits for the relay. */
  chat: Item[];
  queue: Item[];
  queued: number;
  /** The queue was too long and is gone, so the seat needs the state again. */
  overrun: boolean;
  later: Source | null;
  /** Times of the last offers that were answered. */
  offers: number[];
  pendingOffer: { signal: Signal; candidates: Signal[] } | null;
  cancelOffer: () => void;
  cancel: () => void;
};

const newId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');

/** The star: guests are linked to the hub only. Delivery is at most once and in order. */
export class Transport {
  private readonly peers = new Map<number, Peer>();
  /** Never cleared while the own key lives, see `relayCipher`. */
  private ciphers = new Map<string, Promise<RelayCipher>>();
  private cipherKeys: CryptoKeyPair | null = null;
  private blocked: Obstacle | null = null;
  private sealing: Promise<void> = Promise.resolve();
  private opening: Promise<void> = Promise.resolve();
  private isRelaying = false;
  private cancelRelaying = () => {};
  /** Times of the last frames of `later`, and the seat that got the last one. */
  private readonly late: number[] = [];
  private lastLate = -1;
  private wasOpen = false;
  private repeats = 0;
  private cancelRepeat = () => {};
  private over = false;

  private rtc: Rtc | null;
  private mayRelay: boolean;

  constructor(private readonly options: TransportOptions) {
    this.rtc = options.rtc;
    this.mayRelay = options.relay;
  }

  /** The player's choice has changed. Without `rtc` no seat may see this address any longer. */
  choose({ rtc, relay }: Pick<TransportOptions, 'rtc' | 'relay'>): void {
    const isNew = this.rtc === null;
    this.rtc = rtc;
    this.mayRelay = relay;
    for (const peer of this.peers.values())
      if (!rtc) {
        const { link } = peer;
        peer.link = null;
        peer.soon = false;
        peer.relay = true;
        peer.cancel();
        peer.cancelOffer();
        peer.pendingOffer = null;
        link?.close();
      } else if (isNew) {
        peer.redials = 0;
        peer.dialled = 0;
      }
    this.update();
  }

  path(seat: number): Path {
    return this.peers.get(seat)?.path ?? 'down';
  }
  interrupted(seat: number): boolean {
    return this.peers.get(seat)?.link?.interrupted ?? false;
  }

  obstacle(seat: number): Obstacle | null {
    const { view, open } = this.options.room;
    if (!view || !open) return { reason: 'room-offline' };
    if (this.isBlocked()) return this.blocked;
    if (view.relay === 'off' || !this.mayRelay) return { reason: 'relay-off' };
    // Not registered yet: the others could not read a frame from here.
    if (!this.relayKey(view.you)) return { reason: 'room-offline' };
    return this.relayKey(seat) ? null : { reason: 'peer-offline' };
  }

  /** Only the day's end or the room's word lifts a used up quota. Asking earlier counts as abuse. */
  private isBlocked(): boolean {
    const { blocked } = this;
    return (
      blocked !== null &&
      (!('resetAt' in blocked) || this.options.clock.now() < blocked.resetAt)
    );
  }

  /** Call after every change of the room's view, roster or connection. */
  update(): void {
    const { room } = this.options;
    const { view } = room;
    if (!view || this.over) return;
    const seats =
      view.you === view.hub
        ? view.seats.map(({ seat }) => seat).filter((seat) => seat !== view.you)
        : [view.hub];
    for (const peer of [...this.peers.values()])
      if (!seats.includes(peer.seat)) this.drop(peer);
    const reopened = room.open && !this.wasOpen;
    this.wasOpen = room.open;
    for (const seat of seats) {
      const peer = this.peer(seat);
      const info = view.seats.find((item) => item.seat === seat);
      if (view.you !== view.hub && room.open && info?.online) {
        // Offers of a link that is not open yet were lost with the connection.
        const lost = reopened && !peer.link?.open;
        if (lost || peer.dialled !== info.connection)
          this.dial(peer, info.connection);
      }
      this.refresh(peer);
    }
    this.options.on.changed();
  }

  signal(from: number, signal: Signal): void {
    const peer = this.peers.get(from);
    const { view } = this.options.room;
    if (!peer || !view || !this.rtc) return;
    if (signal.type === 'candidates') {
      if (peer.pendingOffer && peer.pendingOffer.candidates.length < 16)
        peer.pendingOffer.candidates.push(signal);
      else if (peer.current) peer.link?.accept(signal, 0);
      return;
    }
    const tag = readTag(signal.sdp);
    const isHub = view.you === view.hub;
    peer.current = false;
    if (!tag || signal.kind !== (isHub ? 'offer' : 'answer')) return;
    if (!isHub) {
      if (tag.id !== peer.link?.id) return;
      if (tag.round !== peer.link.round) return;
      peer.current = true;
      return peer.link.accept(signal, tag.round);
    }
    const { clock } = this.options;
    peer.offers = peer.offers.filter((at) => clock.now() - at < OFFERS.ms);
    if (peer.offers.length >= OFFERS.limit) {
      peer.pendingOffer = { signal, candidates: [] };
      peer.cancelOffer();
      peer.cancelOffer = clock.after(
        OFFERS.ms - (clock.now() - peer.offers[0]!),
        () => {
          const pending = peer.pendingOffer;
          peer.pendingOffer = null;
          if (!pending) return;
          this.signal(from, pending.signal);
          for (const candidate of pending.candidates)
            this.signal(from, candidate);
        },
      );
      return;
    }
    peer.cancelOffer();
    peer.pendingOffer = null;
    peer.offers.push(clock.now());
    if (tag.id !== peer.link?.id) {
      // A restart of a link that this page no longer has. The guest gives it up by itself.
      if (tag.round > 1) return;
      this.connect(peer, tag.id, 'hub');
    }
    peer.current = true;
    peer.link?.accept(signal, tag.round);
  }

  frame(bytes: Uint8Array): void {
    const open = async () => {
      const frame = parseRelay(bytes);
      const { view } = this.options.room;
      const record = frame?.records[0];
      if (!frame || !record || !view || this.over) return;
      const peer = this.peers.get(frame.from);
      const cipher = this.cipher(frame.from);
      if (!peer || !cipher || frame.epoch !== this.epoch()) return;
      const packet = await (
        await cipher
      ).open(record, frame.to === RELAY_BROADCAST);
      if (!packet || this.over) return;
      this.repeats = 0;
      if (peer.path !== 'direct' && !peer.relay) {
        // The other side has given up on the direct link.
        peer.relay = true;
        this.refresh(peer);
      }
      if (packet.length > 0) this.deliver(peer, packet);
    };
    // One bad frame, for example under a key that was replaced, must not stop the next ones.
    this.opening = this.opening.then(open).catch(() => undefined);
  }

  /** The room refused a frame. It does not say which one. */
  failed({ code, lane, reason, resetAt }: Failure): void {
    if (code === 'relay-off') this.blocked = { reason: 'relay-off' };
    else if (code === 'quota' && lane === 'relay')
      this.blocked = {
        reason: isUsedUp(reason) ? 'used-up' : 'quota',
        resetAt: resetAt ?? 0,
      };
    else if (code === 'offline' || code === 'epoch' || code === 'refused') {
      if (this.repeats >= REPEAT.tries) return;
      this.repeats++;
      this.cancelRepeat();
      this.cancelRepeat = this.options.clock.after(REPEAT.ms, () => {
        for (const peer of this.peers.values())
          if (peer.path === 'relay') this.options.on.linked(peer.seat);
      });
      return;
    } else return;
    for (const peer of this.peers.values()) this.refresh(peer);
    this.options.on.changed();
  }

  /** The player asks for another try. */
  retry(): void {
    if (this.blocked?.reason === 'relay-off') this.blocked = null;
    for (const peer of this.peers.values()) {
      peer.redials = 0;
      if (!peer.link?.open) peer.dialled = 0;
    }
    this.update();
  }

  private cancelChat: (() => void) | null = null;
  private idleLeft = 10;
  private idleBatch: Promise<void> = Promise.resolve();
  private gameSerial = 0;

  /** Best effort. A chat line never joins a game's queue or triggers a sync. */
  chat(seat: number, item: Item): boolean {
    const peer = this.peers.get(seat);
    const { length: seats = 2 } = this.options.room.view?.seats ?? [];
    // A line that does not fit beside those for everybody else would wait for ever.
    const limit = relayPayloadLimit(Math.max(1, seats - 1));
    if (this.over || !peer || item.length + 2 > limit) return false;
    if (peer.path === 'direct') {
      if (!peer.link?.hasRoom || peer.later) return false;
      this.sendDirect(peer, [item]);
      return true;
    }
    if (peer.path !== 'relay' || peer.chat.length >= 8) return false;
    peer.chat.push(item);
    this.cancelChat ??= this.options.clock.after(450, () => {
      this.cancelChat = null;
      this.idleBatch = this.idleBatch
        .then(() => this.flushChat())
        .catch(() => undefined);
    });
    return true;
  }

  /** Append only whole items to a packet whose recipients and size limit are already fixed. */
  private fill(seat: number, packet: Item, limit: number): Item {
    const queue = this.peers.get(seat)?.chat;
    if (!queue?.length) return packet;
    let size = packet.length;
    const tail: Item[] = [];
    while (queue.length && size + 2 + queue[0]!.length <= limit) {
      size += 2 + queue[0]!.length;
      tail.push(queue.shift()!);
    }
    if (!tail.length) return packet;
    const result = new Uint8Array(size);
    result.set(packet);
    result.set(pack(tail, limit)[0]!, packet.length);
    return result;
  }

  private async flushChat(): Promise<void> {
    const { room } = this.options;
    const peers = [...this.peers.values()].filter(
      (p) => p.path === 'relay' && p.chat.length,
    );
    if (
      !peers.length ||
      this.over ||
      !this.idleLeft ||
      this.isRelaying ||
      room.delay ||
      !room.sendIdle ||
      !room.roster ||
      !room.view
    )
      return;
    const serial = this.gameSerial;
    const epoch = this.epoch();
    const recipients =
      peers.length === 1
        ? [peers[0]!.seat]
        : room.roster.body.members
            .map((m) => m.seat)
            .filter((s) => s !== room.view!.you && this.relayKey(s));
    if (!recipients.length) return;
    const to = peers.length === 1 ? peers[0]!.seat : RELAY_BROADCAST;
    const limit = relayPayloadLimit(recipients.length);
    const records: Item[] = [];
    const roster = room.roster;
    for (const seat of recipients) {
      const cipher = await this.cipher(seat);
      if (!cipher || room.roster !== roster || this.over) return;
      const packet = this.fill(seat, new Uint8Array(), limit);
      records.push(await cipher.seal(packet, to === RELAY_BROADCAST));
    }
    // A game send may have overtaken encryption. Discard this batch, never
    // send a stale counter or hold up the game to restore ordering.
    if (
      this.over ||
      this.isRelaying ||
      serial !== this.gameSerial ||
      room.roster !== roster
    )
      return;
    if (room.sendIdle(idleRelay({ epoch, from: RELAY_BROADCAST, to, records })))
      this.idleLeft--;
  }

  /** Items for several seats at once, so that the relay needs only one message for all of them. */
  send(batch: ReadonlyMap<number, readonly Item[]>): void {
    for (const [seat, items] of batch) {
      const peer = this.peers.get(seat);
      if (!peer || items.length === 0) continue;
      if (peer.path === 'direct') this.sendDirect(peer, items);
      else if (peer.path === 'relay' && !peer.overrun) {
        peer.queue.push(...items);
        peer.queued += items.reduce((sum, { length }) => sum + length, 0);
        if (peer.queued <= QUEUE_BYTES) continue;
        this.empty(peer);
        peer.overrun = true;
      }
    }
    this.relay();
  }

  /** See `MatchPeers`. */
  later(seat: number, source: Source): void {
    const peer = this.peers.get(seat);
    if (!peer) return;
    peer.later = source;
    if (peer.path === 'direct') this.spare(peer);
    else this.relay();
  }

  private sendDirect(peer: Peer, items: readonly Item[]): void {
    for (const packet of pack(items, PACKET_BYTES)) peer.link?.send(packet);
  }

  /** A direct link has room. */
  private spare(peer: Peer): void {
    while (peer.path === 'direct' && peer.link?.hasRoom && peer.later) {
      const items = this.pull(peer, PACKET_BYTES);
      if (items) this.sendDirect(peer, items);
    }
  }

  private pull(peer: Peer, limit: number): readonly Item[] | null {
    const { later } = peer;
    let items: readonly Item[] | null = null;
    try {
      items = later?.(limit) ?? null;
    } catch {
      // A source that fails is over. The seat asks again.
    }
    // At its end a source may have put the next one in its place.
    if (!items && peer.later === later) peer.later = null;
    return items;
  }

  private empty(peer: Peer): void {
    peer.queue = [];
    peer.queued = 0;
    peer.overrun = false;
  }

  /**
   * Everything for the relay goes through here, one frame after the other. What waits in `queue` goes
   * first, then `later`, each seat in turn.
   */
  private relay(): void {
    if (this.isRelaying || this.over) return;
    this.isRelaying = true;
    this.cancelRelaying();
    this.sealing = this.sealing.then(async () => {
      while (await this.relayNext().catch(() => true));
      this.isRelaying = false;
    });
  }

  /** False if there is nothing to do now. Then a timer or the next message goes on. */
  private async relayNext(): Promise<boolean> {
    if (this.over) return false;
    const { room, clock, on } = this.options;
    const wait = (ms: number) => {
      this.cancelRelaying = clock.after(ms, () => this.relay());
      return false;
    };
    const peers = [...this.peers.values()].filter(
      ({ path }) => path === 'relay',
    );
    const urgent = peers.filter((p) => p.overrun || p.queue.length > 0);
    if (urgent.length > 0) {
      if (room.delay > 0) return wait(room.delay);
      const batch = new Map<number, readonly Item[]>();
      for (const peer of urgent) {
        const { queue, overrun, seat } = peer;
        this.empty(peer);
        if (overrun) on.linked(seat);
        else batch.set(seat, queue);
      }
      await this.sendRelayed(batch);
      return true;
    }
    const waiting = peers
      .filter(({ later }) => later !== null)
      .sort((a, b) => a.seat - b.seat);
    const peer = waiting.find(({ seat }) => seat > this.lastLate) ?? waiting[0];
    if (!peer) return false;
    const now = clock.now();
    while (this.late.length > 0 && now - this.late[0]! >= LATER.ms)
      this.late.shift();
    const pause =
      this.late.length < LATER.limit ? 0 : this.late[0]! + LATER.ms - now;
    const delay = Math.max(room.delay, pause);
    if (delay > 0) return wait(delay);
    this.lastLate = peer.seat;
    const items = this.pull(peer, relayPayloadLimit(1));
    if (!items) return true;
    // A long item takes several frames. All of them count.
    const { length } = pack(items, relayPayloadLimit(1));
    this.late.push(...Array<number>(length).fill(now));
    await this.sendRelayed(new Map([[peer.seat, items]]));
    return true;
  }

  close(): void {
    this.over = true;
    this.cancelChat?.();
    this.cancelRepeat();
    this.cancelRelaying();
    for (const peer of [...this.peers.values()]) this.drop(peer);
  }

  private peer(seat: number): Peer {
    let peer = this.peers.get(seat);
    if (!peer) {
      peer = {
        seat,
        link: null,
        current: false,
        relay: this.rtc === null,
        soon: false,
        path: 'down',
        ident: '',
        dialled: 0,
        redials: 0,
        parts: new Parts(),
        chat: [],
        queue: [],
        queued: 0,
        overrun: false,
        later: null,
        offers: [],
        pendingOffer: null,
        cancelOffer: () => {},
        cancel: () => {},
      };
      this.peers.set(seat, peer);
    }
    return peer;
  }

  private drop(peer: Peer): void {
    this.peers.delete(peer.seat);
    peer.cancel();
    peer.cancelOffer();
    peer.pendingOffer = null;
    const { link } = peer;
    peer.link = null;
    link?.close();
    if (peer.path === 'direct' || peer.path === 'relay')
      this.options.on.unlinked(peer.seat);
    peer.path = 'down';
  }

  /** Guest only. An open link is kept if the hub still has it. */
  private dial(peer: Peer, connection: number): void {
    peer.dialled = connection;
    if (!this.rtc) return;
    if (peer.link?.open) return peer.link.probe();
    this.connect(peer, newId(), 'guest');
  }

  private connect(peer: Peer, id: string, role: 'guest' | 'hub'): void {
    const { clock, room, on } = this.options;
    const { rtc } = this;
    if (!rtc) return;
    const old = peer.link;
    peer.link = null;
    peer.soon = false;
    peer.cancel();
    old?.close();
    const link: Link = new Link(id, role, rtc, clock, {
      signal: (signal) => {
        const online = room.view?.seats.some(
          (item) => item.seat === peer.seat && item.online,
        );
        if (peer.link === link && online)
          room.send({ ...signal, to: peer.seat });
      },
      opened: () => {
        if (peer.link !== link) return;
        peer.cancel();
        peer.relay = false;
        peer.redials = 0;
        this.refresh(peer);
        on.changed();
      },
      packet: (packet) => this.deliver(peer, packet),
      drained: () => {
        if (peer.link === link) this.spare(peer);
      },
      closed: (unknown) => {
        if (peer.link === link) this.lost(peer, role, unknown);
      },
    });
    peer.link = link;
    peer.cancel = clock.after(DIRECT_MS, () => {
      peer.relay = true;
      if (link.stuck) link.close();
      this.refresh(peer);
      on.changed();
    });
    this.refresh(peer);
  }

  private lost(peer: Peer, role: 'guest' | 'hub', unknown: boolean): void {
    const { room, clock, on } = this.options;
    const wasDirect = peer.path === 'direct';
    peer.link = null;
    peer.cancel();
    const redial = () => {
      peer.soon = false;
      const hub = room.view?.seats.find(({ seat }) => seat === peer.seat);
      if (room.open && hub?.online) this.dial(peer, hub.connection);
      // The next view that shows the hub online calls it.
      else peer.dialled = 0;
      this.refresh(peer);
    };
    if (!wasDirect) peer.relay = true;
    if (role === 'guest' && !this.over) {
      if (unknown) redial();
      else if (wasDirect) {
        peer.soon = true;
        peer.cancel = clock.after(REPLACE_MS, redial);
      } else if (peer.redials < REDIAL.tries)
        peer.cancel = clock.after(REDIAL.first * 2 ** peer.redials++, redial);
    }
    this.refresh(peer);
    on.changed();
  }

  private refresh(peer: Peer): void {
    if (this.peers.get(peer.seat) !== peer) return;
    const old = peer.path;
    const relay = peer.relay && this.obstacle(peer.seat) === null;
    peer.path = peer.link?.open
      ? 'direct'
      : relay
        ? 'relay'
        : peer.link || peer.soon
          ? 'connecting'
          : 'down';
    const linked = peer.path === 'direct' || peer.path === 'relay';
    const ident = !linked
      ? ''
      : peer.path === 'relay'
        ? `${this.epoch()} ${this.relayKey(peer.seat)} ${this.relayKey(this.options.room.view!.you)}`
        : peer.link!.id;
    if (ident === peer.ident) return;
    peer.ident = ident;
    peer.chat = [];
    peer.parts = new Parts();
    this.empty(peer);
    peer.later = null;
    if (linked) this.options.on.linked(peer.seat);
    else if (old === 'direct' || old === 'relay')
      this.options.on.unlinked(peer.seat);
  }

  private deliver(peer: Peer, packet: Uint8Array): void {
    const items = unpack(packet);
    const whole = items && peer.parts.take(items);
    if (whole && whole.length > 0) this.options.on.items(peer.seat, whole);
  }

  private epoch(): number {
    return this.options.room.view?.match.epoch?.number ?? 1;
  }

  /** Relay key of a seat that the room would deliver to right now. */
  private relayKey(seat: number): string | null {
    const { view, roster } = this.options.room;
    const members = view?.match.epoch?.members;
    if (
      !view?.seats.find((item) => item.seat === seat)?.online ||
      (members && !members.includes(seat))
    )
      return null;
    return (
      roster?.body.members.find((item) => item.seat === seat)?.relayKey ?? null
    );
  }

  private cipher(seat: number): Promise<RelayCipher> | null {
    const { view, relayKeys } = this.options.room;
    const key = this.relayKey(seat);
    if (!view || !relayKeys || !key) return null;
    if (this.cipherKeys !== relayKeys) {
      this.cipherKeys = relayKeys;
      this.ciphers = new Map();
    }
    const epoch = this.epoch();
    const name = `${epoch} ${seat} ${key}`;
    let cipher = this.ciphers.get(name);
    if (!cipher) {
      const context = { room: view.room, epoch, me: view.you, peer: seat };
      cipher = relayCipher(context, relayKeys, key);
      this.ciphers.set(name, cipher);
    }
    return cipher;
  }

  private async sendRelayed(
    relayed: ReadonlyMap<number, readonly Item[]>,
  ): Promise<void> {
    const { view, roster } = this.options.room;
    if (!view || !roster) return;
    // A broadcast needs one record for each seat the room would send it to, in seat order.
    const everyone = roster.body.members
      .map(({ seat }) => seat)
      .filter((seat) => seat !== view.you && this.relayKey(seat));
    const limit = relayPayloadLimit(Math.max(1, everyone.length));
    const packed = (most: number) =>
      new Map([...relayed].map(([seat, items]) => [seat, pack(items, most)]));
    // Whichever way takes fewer messages. In a full room a long item for everybody goes out as a few
    // parts for all, and not as one message for each.
    const shared = packed(limit);
    const single = packed(relayPayloadLimit(1));
    const counts = (all: ReadonlyMap<number, readonly Item[]>) =>
      [...all.values()].map(({ length }) => length);
    const queues =
      Math.max(...counts(shared)) < counts(single).reduce((a, b) => a + b, 0)
        ? shared
        : single;
    while (queues.size > 0) {
      const round = new Map<number, Item>();
      for (const [seat, queue] of queues) {
        round.set(seat, queue.shift()!);
        if (queue.length === 0) queues.delete(seat);
      }
      const together =
        round.size > 1 &&
        [...round].every(
          ([seat, packet]) => everyone.includes(seat) && packet.length <= limit,
        );
      if (together)
        await this.sendFrame(
          RELAY_BROADCAST,
          everyone.map((seat) => [seat, round.get(seat) ?? new Uint8Array(0)]),
        );
      else
        for (const [seat, packet] of round)
          await this.sendFrame(seat, [[seat, packet]]);
    }
  }

  private async sendFrame(
    to: number,
    packets: readonly (readonly [number, Item])[],
  ): Promise<void> {
    this.gameSerial++;
    const epoch = this.epoch();
    const ciphers = packets.map(([seat]) => this.cipher(seat));
    const records: Uint8Array[] = [];
    for (const [index, [seat, packet]] of packets.entries()) {
      const cipher = await ciphers[index];
      if (!cipher) return;
      const filled = this.fill(seat, packet, relayPayloadLimit(packets.length));
      records.push(await cipher.seal(filled, to === RELAY_BROADCAST));
    }
    const frame = { epoch, from: RELAY_BROADCAST, to, records };
    this.options.room.send(encodeRelay(frame));
  }
}
