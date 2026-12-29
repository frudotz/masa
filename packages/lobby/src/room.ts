import { bytesToHex } from '@masa/game-engine';
import { authenticate, generateRoomKey, webCryptoP256 } from '@masa/protocol';
import type { Body, Signed } from '@masa/protocol';
import type { Clock } from './clock';
import type { SeatRecord, SeatStore } from './seats';
import { call, isUsedUp, RoomError } from './service';
import type {
  Command,
  Failure,
  Invite,
  Knock,
  RoomView,
  ServerMessage,
  Signal,
} from './service';

export type RoomDeps = {
  /** Origin of the room service, without a slash at the end. */
  readonly service: string;
  readonly seats: SeatStore;
  readonly clock: Clock;
  readonly locks: Pick<LockManager, 'request'>;
  readonly fetch: typeof fetch;
  readonly WebSocket: typeof WebSocket;
  /** False puts the next try off until `wake`. Each one counts against the seat's share. */
  readonly mayConnect?: () => boolean;
};

/** Why the client stopped. It does not reconnect by itself from any of these. */
export type StopReason =
  | 'left'
  /** The same seat was opened in another tab. */
  | 'replaced'
  | 'removed'
  /** Nobody answered this visitor's knock in time. The code may still be good. */
  | 'unanswered'
  | 'expired'
  | 'quota'
  /** This room or seat may not use more, a new room may. */
  | 'used-up'
  /** Too many failed attempts in a row. */
  | 'unreachable';
export type RoomStatus =
  | { readonly state: 'connecting' | 'open' | 'waiting' }
  /** Connected, but the room may not work before `resetAt`, so nothing is sent to it. */
  | {
      readonly state: 'quiet';
      readonly reason: 'quota' | 'used-up';
      readonly resetAt: number;
    }
  | {
      readonly state: 'stopped';
      readonly reason: StopReason;
      readonly resetAt: number | null;
    };

export type Roster = Signed<Body<'ROSTER'>>;
export type RoomEvent =
  | { readonly type: 'status' | 'view' | 'roster' }
  | { readonly type: 'signal'; readonly from: number; readonly signal: Signal }
  /** GRANT or BASE certificate, not yet verified. */
  | { readonly type: 'evidence'; readonly wire: Uint8Array }
  | { readonly type: 'frame'; readonly bytes: Uint8Array }
  | { readonly type: 'failure'; readonly failure: Failure };

const PROTOCOL = 'masa.v1';
/** The service allows a seat 150 messages in a minute, also over reconnects, and then hangs up. */
const PACE = { limit: 120, ms: 60_000 };
/** The service allows 10 resumes in 10 minutes, so ten tries take a little longer than six. */
const BACKOFF = { first: 500, last: 120_000, tries: 10, rate: 60_000 };
/** A connection that lasted this long resets the backoff. A guest has about 48 in one room. */
const STEADY_MS = 5 * 60_000;
/** The room keeps a knock for a minute. This visitor does not know its clock, so a little longer. */
const KNOCK_MS = 61_000;
/** The room normally answers a goodbye at once. */
const LEAVE_MS = 2_000;
/** These work without any quota. */
const FREE: ReadonlySet<string> = new Set<Command['type']>(['leave', 'kick']);
const STOPS: Readonly<Record<number, StopReason>> = {
  1000: 'left',
  4001: 'replaced',
  4003: 'removed',
  4004: 'expired',
};

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const { subtle } = globalThis.crypto;

function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}
const hashOf = async (token: string) =>
  bytesToHex(
    new Uint8Array(await subtle.digest('SHA-256', encoder.encode(token))),
  );
const rawKey = async (key: CryptoKey) =>
  bytesToHex(new Uint8Array(await subtle.exportKey('raw', key)));

async function newRecord(
  room: string,
  token: string,
  now: number,
  code?: string,
) {
  const keys = await generateRoomKey(subtle);
  return {
    room,
    current: token,
    next: newToken(),
    keys,
    signingKey: await rawKey(keys.publicKey),
    roomKey: null,
    savedAt: now,
    ...(code === undefined ? {} : { code }),
  } satisfies SeatRecord;
}

async function newRelayKeys(): Promise<[CryptoKeyPair, string]> {
  const keys = (await subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits'],
  )) as CryptoKeyPair;
  return [keys, await rawKey(keys.publicKey)];
}

/** Every write of a seat record happens under this lock, on what is stored at that moment. */
const withSeat = async <T>(
  deps: RoomDeps,
  room: string,
  work: () => Promise<T>,
): Promise<T> => await deps.locks.request('masa-seat:' + room, work);

type Entered = { readonly room: string; readonly ticket: string };

/** One seat in one room: its credentials, its socket and the last state it was told. */
export class RoomClient {
  view: RoomView | null = null;
  roster: Roster | null = null;
  /** Known to the owner until the page is reloaded. Then only `rotate` brings a new one. */
  invite: Invite | null = null;
  /** End of the wait for the owner's answer, for a visitor who came with a code. */
  knockUntil: number | null = null;
  status: RoomStatus = { state: 'connecting' };
  /** Fresh for each connection, so a counter never starts again under a used key. */
  relayKeys: CryptoKeyPair | null = null;
  private relayKey = '';
  private socket: WebSocket | null = null;
  private registered = false;
  private turn = 0;
  private failures = 0;
  private incoming = Promise.resolve();
  private readonly sent: number[] = [];
  private backlog: (string | Uint8Array<ArrayBuffer>)[] = [];
  private cancelDrain = () => {};
  private cancelRetry = () => {};
  /** A try is due, but this is no time for it. */
  private parked = false;
  private cancelSteady = () => {};
  /** Ends this visitor's own knock, or takes one that is too old off the owner's list. */
  private cancelKnock = () => {};
  /** How this visitor knocked. After a lost connection the same knock goes on. */
  private knock: (() => Promise<Entered>) | null = null;
  /** Clock of the room minus the own clock. */
  private offset = 0;
  /** The seat was stored before this client asked for one. */
  private wasKnown = false;
  /** The store still has an older seat of this room. The first view of the new one replaces it. */
  private unsaved = false;
  /** Set once the player leaves. Ends the wait for the room, which closes the socket. */
  private goodbye: (() => void) | null = null;
  /** The room said `quota` for text or relay frames. Sending more would only get this seat cut off. */
  private readonly quiet = {
    room: { until: 0, cancel: () => {} },
    relay: { until: 0, cancel: () => {} },
  };

  private constructor(
    private readonly deps: RoomDeps,
    private record: SeatRecord,
    private readonly listener: (event: RoomEvent) => void,
  ) {}

  static async create(
    deps: RoomDeps,
    name: string,
    listener: (event: RoomEvent) => void,
  ): Promise<RoomClient> {
    const token = newToken();
    const answer = await call<Entered & Invite>(
      deps.fetch,
      deps.service + '/v1/create',
      { name, resume: await hashOf(token) },
      deps.clock.now(),
    );
    const client = await RoomClient.seated(deps, answer.room, token, listener);
    client.invite = { secret: answer.secret, code: answer.code };
    void client.connect(answer.ticket);
    return client;
  }

  /** `invite` is the content of a link, or a code that lets the visitor knock. */
  static async join(
    deps: RoomDeps,
    invite:
      | { readonly room: string; readonly secret: string }
      | { readonly code: string },
    name: string,
    listener: (event: RoomEvent) => void,
  ): Promise<RoomClient> {
    const token = newToken();
    const enter = async (token: string) =>
      call<Entered>(
        deps.fetch,
        deps.service + '/v1/join',
        { ...invite, name, resume: await hashOf(token) },
        deps.clock.now(),
      );
    if ('code' in invite) {
      // Only the answer names the room. This visitor may have a seat there already.
      const { room, ticket } = await enter(token).catch(async (error) => {
        const { code } = error as RoomError;
        const last = await deps.seats.latest().catch(() => null);
        // A full or locked table refuses its own members too, if they come with the code.
        if (code !== 'refused' || last?.code !== invite.code) throw error;
        return { room: last.room, ticket: null };
      });
      const known = await RoomClient.known(deps, room, listener);
      if (known && (await known.takeBack())) return known;
      if (ticket === null) throw new RoomError('refused');
      const client = await RoomClient.seated(
        deps,
        room,
        token,
        listener,
        'keep',
        invite.code,
      );
      client.knock = () => enter(token);
      void client.connect(ticket);
      return client;
    }
    const { room } = invite;
    const known = await RoomClient.known(deps, room, listener);
    if (known && (await known.takeBack())) return known;
    // The same link again, for example after a lost answer: the stored token gives the same seat.
    // Stored first: if the answer gets lost, the seat can still be resumed.
    const client =
      known ?? (await RoomClient.seated(deps, room, token, listener, 'take'));
    try {
      const { ticket } = await enter(client.record.current);
      void client.connect(ticket);
      return client;
    } catch (error) {
      const { code } = error as RoomError;
      // An old link says nothing about a seat that is there already. It may still hold a match.
      if (!client.wasKnown && code !== 'unreachable') await client.forget();
      throw error;
    }
  }

  /** Takes a stored seat again, by default the last one. Null if there is none. */
  static async resume(
    deps: RoomDeps,
    room: string | null,
    listener: (event: RoomEvent) => void,
  ): Promise<RoomClient | null> {
    const record = await (room ? deps.seats.get(room) : deps.seats.latest());
    if (!record) return null;
    const client = new RoomClient(deps, record, listener);
    void client.connect();
    return client;
  }

  private static async known(
    deps: RoomDeps,
    room: string,
    listener: (event: RoomEvent) => void,
  ): Promise<RoomClient | null> {
    const record = await deps.seats.get(room).catch(() => null);
    if (!record) return null;
    const client = new RoomClient(deps, record, listener);
    client.wasKnown = true;
    return client;
  }

  /**
   * A client for a new seat, stored at once if the store has none of this room. If it has one,
   * `known` decides: take that one, or keep it until the room confirms the new one.
   */
  private static async seated(
    deps: RoomDeps,
    room: string,
    token: string,
    listener: (event: RoomEvent) => void,
    known: 'take' | 'keep' = 'keep',
    code?: string,
  ): Promise<RoomClient> {
    const fresh = await newRecord(room, token, deps.clock.now(), code);
    return withSeat(deps, room, async () => {
      try {
        const old = await RoomClient.known(deps, room, listener);
        if (old && known === 'take') return old;
        const client = new RoomClient(deps, fresh, listener);
        if (old) client.unsaved = true;
        else await deps.seats.put(fresh);
        return client;
      } catch {
        throw new RoomError('storage');
      }
    });
  }

  /**
   * Connects to the stored seat. False if the room does not know it any more. Any other error says
   * nothing about the seat, so nobody may ask for a second one after it.
   */
  private async takeBack(): Promise<boolean> {
    try {
      void this.connect(await this.resume());
      return true;
    } catch (error) {
      if (!(error instanceof RoomError)) throw new RoomError('storage');
      if (error.code === 'refused') return false;
      throw error;
    }
  }

  get room(): string {
    return this.record.room;
  }
  get keys(): CryptoKeyPair {
    return this.record.keys;
  }
  get signingKey(): string {
    return this.record.signingKey;
  }
  /** The code this visitor came with, to knock once more. */
  get code(): string | null {
    return this.record.code ?? null;
  }
  /** Visitors who can still be let in. */
  get knocks(): readonly Knock[] {
    const now = this.deps.clock.now() + this.offset;
    return (this.view?.knocks ?? []).filter(({ until }) => now < until);
  }
  get open(): boolean {
    return this.registered;
  }

  /**
   * False if there is no connection or no quota. Nothing is kept for later: state is sent again
   * instead. Bytes are relay frames.
   */
  send(message: Command | string | Uint8Array<ArrayBuffer>): boolean {
    const lane = message instanceof Uint8Array ? 'relay' : 'room';
    const isFree = typeof message === 'object' && 'type' in message;
    // It is the last message, so it cannot wait for its turn.
    if (typeof message === 'object' && 'type' in message)
      if (message.type === 'leave' && this.registered) {
        this.socket?.send(JSON.stringify(message));
        return true;
      }
    // A browser takes a message for a closing socket without a word and throws it away.
    if (
      !this.registered ||
      this.socket?.readyState !== 1 ||
      (this.deps.clock.now() < this.quiet[lane].until &&
        !(isFree && FREE.has(message.type)))
    )
      return false;
    this.push(
      typeof message === 'string' || message instanceof Uint8Array
        ? message
        : JSON.stringify(message),
    );
    return true;
  }

  /** How long the next message would have to wait for its turn, in milliseconds. */
  get delay(): number {
    const now = this.deps.clock.now();
    const recent = this.sent.filter((at) => now - at < PACE.ms);
    const ahead = recent.length + this.backlog.length - PACE.limit;
    if (ahead < 0) return 0;
    return recent[Math.min(ahead, recent.length - 1)]! + PACE.ms - now;
  }

  /** Outside the game's 120/min queue. At most ten per transport, leaving
   * headroom under the service's 150/min seat limit. Never wait for a socket. */
  sendIdle(bytes: Uint8Array<ArrayBuffer>): boolean {
    if (
      !this.registered ||
      !this.socket ||
      this.socket.bufferedAmount ||
      this.backlog.length ||
      this.deps.clock.now() < this.quiet.relay.until
    )
      return false;
    this.socket.send(bytes);
    return true;
  }

  sendWire(wire: Uint8Array): boolean {
    return this.send(decoder.decode(wire));
  }

  /** Starts again after `stopped` or during a long wait. */
  retry(): void {
    const { status } = this;
    if (
      status.state === 'open' ||
      status.state === 'connecting' ||
      status.state === 'quiet' ||
      (status.state === 'stopped' &&
        ['left', 'removed', 'unanswered', 'expired'].includes(status.reason)) ||
      (status.state === 'stopped' &&
        status.resetAt !== null &&
        this.deps.clock.now() < status.resetAt)
    )
      return;
    this.failures = 0;
    this.cancelRetry();
    void this.connect();
  }

  /** The page is visible or online again. At most one try for each call. */
  wake(): void {
    const { status, parked } = this;
    const gaveUp =
      status.state === 'stopped' && status.reason === 'unreachable';
    if ((parked || gaveUp) && this.mayConnect()) void this.connect();
  }

  /**
   * Gives the seat up and forgets it. The room hears of it first: otherwise the seat stays taken,
   * and the others wait for a player who will not come back. Not longer than `LEAVE_MS`.
   */
  async leave(): Promise<void> {
    const { state } = this.status;
    const isSeat = this.registered || state === 'connecting';
    if (isSeat && this.knockUntil === null && !this.goodbye)
      await new Promise<void>((resolve) => {
        const cancel = this.deps.clock.after(LEAVE_MS, resolve);
        this.goodbye = () => {
          cancel();
          resolve();
        };
        // If the connection is just being made, `seen` says it.
        this.send({ type: 'leave' });
      });
    this.stop('left');
    await this.forget();
  }

  /**
   * New relay keys, and with them a new roster from the room. A START names the roster, so all
   * seats can sign another one after this.
   */
  async renew(): Promise<void> {
    const { socket } = this;
    const [relayKeys, relayKey] = await newRelayKeys();
    if (!this.registered || this.socket !== socket) return;
    this.roster = null;
    this.relayKeys = relayKeys;
    this.relayKey = relayKey;
    this.register();
  }

  /** Not if another tab has put a new seat in its place. */
  private forget(): Promise<void> {
    const { deps, room, signingKey } = this;
    return withSeat(deps, room, async () => {
      const record = await deps.seats.get(room);
      if (
        record?.signingKey === signingKey &&
        record.current === this.record.current
      )
        await deps.seats.delete(room);
    }).catch(() => undefined);
  }

  /** Ends the connection only. The seat can be resumed. */
  close(): void {
    this.turn++;
    this.parked = false;
    this.hangUp();
    this.cancelRetry();
    this.cancelKnock();
    this.quiet.room.cancel();
    this.quiet.relay.cancel();
  }

  private async connect(first?: string): Promise<void> {
    const turn = ++this.turn;
    this.parked = false;
    this.setStatus({ state: 'connecting' });
    try {
      const ticket = first ?? (await this.comeBack());
      const [relayKeys, relayKey] = await newRelayKeys();
      if (turn !== this.turn) return;
      const url = this.deps.service.replace(/^http/, 'ws') + '/v1/socket';
      const socket = new this.deps.WebSocket(url, [
        PROTOCOL,
        `${this.room}.${ticket}`,
      ]);
      socket.binaryType = 'arraybuffer';
      this.socket = socket;
      // The old one still names the relay key of the last connection.
      this.roster = null;
      this.relayKeys = relayKeys;
      this.relayKey = relayKey;
      socket.onmessage = ({ data }) => {
        this.next(async () => {
          if (this.socket === socket) await this.receive(data);
        });
      };
      socket.onclose = ({ code }) => {
        this.next(() => {
          if (this.socket === socket) this.closed(code);
        });
      };
    } catch (error) {
      if (turn === this.turn) this.failed(error);
    }
  }

  /** In order. One message that cannot be handled must not stop all that come after it. */
  private next(work: () => Promise<void> | void): void {
    this.incoming = this.incoming.then(work).catch(() => undefined);
  }

  /** The owner may have said yes meanwhile, so a seat goes before another knock. */
  private async comeBack(): Promise<string> {
    try {
      return await this.resume();
    } catch (error) {
      const isRefused = error instanceof RoomError && error.code === 'refused';
      if (!isRefused || !this.knock || this.knockUntil === null) throw error;
      return (await this.knock()).ticket;
    }
  }

  /** ADR-0004: the replacement is stored before it is announced, so a lost answer is harmless. */
  private async resume(): Promise<string> {
    const { deps, room } = this;
    return withSeat(deps, room, async () => {
      const record = this.unsaved ? this.record : await deps.seats.get(room);
      if (!record) throw new RoomError('refused');
      this.record = {
        ...record,
        roomKey: record.roomKey ?? this.record.roomKey,
      };
      const { ticket } = await call<Entered>(
        deps.fetch,
        deps.service + '/v1/resume',
        {
          room,
          current: record.current,
          next: await hashOf(record.next),
        },
        // The clock of the room, as in every answer of the service that names a time.
        deps.clock.now() + this.offset,
      );
      await this.save({
        ...record,
        roomKey: this.record.roomKey,
        current: record.next,
        next: newToken(),
        savedAt: deps.clock.now(),
      });
      return ticket;
    });
  }

  private async save(record: SeatRecord): Promise<void> {
    await this.deps.seats.put(record);
    this.record = record;
    this.unsaved = false;
  }

  private failed(error: unknown): void {
    if (!(error instanceof RoomError)) return this.wait(0);
    if (error.code === 'refused') {
      // The room has never confirmed this seat: it was a knock, and its time is over.
      const { code, roomKey } = this.record;
      this.stop(code && roomKey === null ? 'unanswered' : 'expired');
      void this.forget();
    } else if (error.code === 'quota' || error.code === 'used-up')
      this.stop(error.code, (error.resetAt ?? 0) - this.offset);
    else this.wait(error.code === 'rate' ? BACKOFF.rate : 0);
  }

  private closed(code: number): void {
    this.hangUp();
    const reason = STOPS[code];
    if (!reason) return this.wait(code === 4008 ? BACKOFF.rate : 0);
    this.stop(reason);
    if (reason !== 'replaced') void this.forget();
  }

  private wait(least: number): void {
    if (this.failures >= BACKOFF.tries) return this.stop('unreachable');
    const delay = Math.min(BACKOFF.last, BACKOFF.first * 2 ** this.failures++);
    this.setStatus({ state: 'waiting' });
    this.cancelRetry = this.deps.clock.after(
      Math.max(least, delay * (0.75 + Math.random() / 2)),
      () => {
        if (this.mayConnect()) void this.connect();
        else this.parked = true;
      },
    );
  }

  private mayConnect(): boolean {
    return this.deps.mayConnect?.() ?? true;
  }

  private stop(reason: StopReason, resetAt: number | null = null): void {
    this.close();
    this.goodbye?.();
    this.knockUntil = null;
    this.setStatus({ state: 'stopped', reason, resetAt });
  }

  private hangUp(): void {
    const { socket } = this;
    this.socket = null;
    this.registered = false;
    this.backlog = [];
    this.cancelDrain();
    this.cancelSteady();
    // The service counts a normal close as an absence, not as leaving.
    if (socket && socket.readyState < 2) socket.close(1000);
  }

  private setStatus(status: RoomStatus): void {
    this.status = status;
    this.listener({ type: 'status' });
  }

  private push(data: string | Uint8Array<ArrayBuffer>): void {
    this.backlog.push(data);
    this.drain();
  }

  private drain(): void {
    this.cancelDrain();
    const now = this.deps.clock.now();
    while (this.sent.length > 0 && now - this.sent[0]! >= PACE.ms)
      this.sent.shift();
    while (this.backlog.length > 0 && this.sent.length < PACE.limit) {
      this.sent.push(now);
      this.socket?.send(this.backlog.shift()!);
    }
    if (this.backlog.length > 0)
      this.cancelDrain = this.deps.clock.after(
        PACE.ms - (now - this.sent[0]!),
        () => this.drain(),
      );
  }

  private async receive(data: unknown): Promise<void> {
    if (data instanceof ArrayBuffer)
      return this.listener({ type: 'frame', bytes: new Uint8Array(data) });
    if (typeof data !== 'string') return;
    if (data.startsWith('{"payload":')) return this.wire(encoder.encode(data));
    let message: ServerMessage;
    try {
      message = JSON.parse(data) as ServerMessage;
    } catch {
      return;
    }
    switch (message.type) {
      case 'room':
        return this.seen(message);
      case 'invite':
        this.invite = { secret: message.secret, code: message.code };
        return this.listener({ type: 'view' });
      case 'knock':
        if (this.knockUntil !== message.until) {
          this.knockUntil = message.until;
          this.cancelKnock();
          this.cancelKnock = this.deps.clock.after(KNOCK_MS, () => {
            this.stop('unanswered');
            void this.forget();
          });
        }
        return this.listener({ type: 'view' });
      case 'description':
      case 'candidates': {
        const { from, ...signal } = message;
        return this.listener({ type: 'signal', from, signal });
      }
      case 'error':
        return this.failure(message);
    }
  }

  private failure(failure: Failure): void {
    if (failure.code === 'refused' && this.knockUntil !== null) {
      this.stop('removed');
      void this.forget();
      return;
    }
    if (failure.code !== 'quota')
      return this.listener({ type: 'failure', failure });
    const { clock } = this.deps;
    const { lane = 'room', reason } = failure;
    const resetAt = (failure.resetAt ?? 0) - this.offset;
    const quiet = this.quiet[lane];
    quiet.until = resetAt;
    quiet.cancel();
    quiet.cancel = clock.after(Math.max(0, resetAt - clock.now()), () =>
      this.speak(lane),
    );
    const isText = (item: unknown) => typeof item === 'string';
    this.backlog = this.backlog.filter(
      (item) => isText(item) !== (lane === 'room'),
    );
    if (lane === 'room')
      this.setStatus({
        state: 'quiet',
        reason: isUsedUp(reason) ? 'used-up' : 'quota',
        resetAt,
      });
    this.listener({ type: 'failure', failure: { ...failure, resetAt } });
  }

  /** The quota is there again. */
  private speak(lane: 'room' | 'relay'): void {
    if (!this.registered) return;
    if (lane === 'room') {
      if (!this.roster) this.register();
      this.setStatus({ state: 'open' });
    }
    this.listener({ type: 'view' });
  }

  private register(): void {
    const { signingKey, relayKey } = this;
    this.push(JSON.stringify({ type: 'register', signingKey, relayKey }));
  }

  private async seen(view: RoomView): Promise<void> {
    if (view.room !== this.room) return;
    if (this.record.roomKey === null) await this.pin(view.roomKey);
    if (view.roomKey !== this.record.roomKey) return;
    // It names a seat that left. Whoever sits there next may have the same numbers. A roster that
    // came before its view stays, because the room sends it only once.
    const isGone = ({ seat }: { readonly seat: number }) =>
      !view.seats.some((item) => item.seat === seat);
    if (this.roster?.body.members.some(isGone)) this.roster = null;
    this.view = view;
    this.offset = view.now - this.deps.clock.now();
    this.knockUntil = null;
    this.watchKnocks();
    if (!this.registered && this.socket) {
      this.registered = true;
      this.quiet.room.until = 0;
      if (this.goodbye) return void this.send({ type: 'leave' });
      this.register();
      this.cancelSteady = this.deps.clock.after(
        STEADY_MS,
        () => (this.failures = 0),
      );
      this.setStatus({ state: 'open' });
    }
    this.listener({ type: 'view' });
  }

  /** The room does not say when a knock runs out, and nobody can be let in after that. */
  private watchKnocks(): void {
    this.cancelKnock();
    const [first] = this.knocks.map(({ until }) => until).sort((a, b) => a - b);
    if (first === undefined) return;
    const left = first - this.offset - this.deps.clock.now();
    this.cancelKnock = this.deps.clock.after(left, () => {
      this.listener({ type: 'view' });
      this.watchKnocks();
    });
  }

  /** If it cannot be stored, the seat still works, and the next resume stores it. */
  private async pin(roomKey: string): Promise<void> {
    const { deps, room, signingKey } = this;
    this.record = { ...this.record, roomKey };
    await withSeat(deps, room, async () => {
      if (this.unsaved) return this.save(this.record);
      // Another tab may have changed the tokens since this one read them.
      const record = await deps.seats.get(room);
      if (record?.signingKey === signingKey && record.roomKey === null)
        await deps.seats.put({ ...record, roomKey });
    }).catch(() => undefined);
  }

  private async wire(wire: Uint8Array): Promise<void> {
    if (!this.view || !this.record.roomKey) return;
    const { room, record, view } = this;
    const packet = await authenticate(wire, webCryptoP256(subtle), {
      room,
      roomKey: record.roomKey!,
      match: view.match.id,
    });
    const message = packet?.message;
    if (message && 'body' in message) {
      if (message.body.kind !== 'ROSTER') return;
      this.roster = { body: message.body, sig: message.sig };
      return this.listener({ type: 'roster' });
    }
    // Needs the START to be verified. The match does that.
    this.listener({ type: 'evidence', wire });
  }
}
