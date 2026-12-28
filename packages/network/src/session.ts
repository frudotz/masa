import { canonical, canonicalBytes } from '@masa/game-engine';
import type { Json } from '@masa/game-sdk';
import {
  Agreement,
  RoomClient,
  RoomError,
  seatStore,
  systemClock,
  Database,
  verifyStart,
  voteStart,
} from '@masa/lobby';
import type {
  Clock,
  Invite,
  Knock,
  Offer,
  RoomDeps,
  RoomErrorCode,
  RoomEvent,
  Start,
  RoomStatus,
  Terms,
} from '@masa/lobby';
import { encodeWire, parseWire, webCryptoP256 } from '@masa/protocol';
import type { Body } from '@masa/protocol';
import type { Rtc } from './link';
import { Match, readNote } from './match';
import type { Game, MatchProblem } from './match';
import type { Item } from './packet';
import { matchStore } from './store';
import { Transport } from './transport';
import type { Obstacle, Path } from './transport';

/** Free, without an account, so nothing can be billed (ADR-0006). */
export const STUN: readonly RTCIceServer[] = [
  { urls: 'stun:stun.cloudflare.com:3478' },
];
/** A blink is not reported: every report and every return costs the room a row. */
const REPORT_MS = 3_000;
/** A guest lets the hub speak first, unless the hub itself is offline. */
const DOUBT_MS = 8_000;
const AGREE_MS = 15_000;
const NAME_LENGTH = 24;

export type SessionOptions = {
  readonly service: string;
  /** Rules of a match, or null if this browser does not know the game or its settings. */
  readonly game: (
    start: Start,
    seat: number,
    seats: readonly number[],
  ) => Game | null;
  /** The player's own choice, see the settings screen. */
  readonly relay?: boolean;
  /** Replaceable for tests. Everything defaults to the browser. */
  readonly rtc?: Rtc | null;
  readonly database?: Database;
  readonly clock?: Clock;
  readonly locks?: Pick<LockManager, 'request'>;
  readonly fetch?: typeof fetch;
  readonly WebSocket?: typeof WebSocket;
};

/** What the player can do when seats cannot reach each other. */
export type Way = 'retry' | 'manual' | 'local';
export type SessionSeat = {
  readonly id: string;
  readonly seat: number;
  readonly name: string;
  readonly role: 'host' | 'guest';
  readonly ready: boolean;
  readonly connected: boolean;
  readonly isLocal: boolean;
};
export type SessionSnapshot = {
  readonly mode:
    | 'direct'
    | 'relay'
    | 'reconnecting'
    | 'paused'
    | 'quota-exhausted'
    | 'relay-disabled';
  readonly matchStatus: 'idle' | 'lobby' | 'playing' | 'paused' | 'finished';
  readonly room: string | null;
  /** For the owner, until the page is reloaded. */
  readonly invite: Invite | null;
  readonly knocks: readonly Knock[];
  /** Set while the owner has not answered this visitor's knock. */
  readonly knockUntil: number | null;
  /** Nobody else can join. */
  readonly locked: boolean;
  readonly gameId: string | null;
  readonly settings: Json;
  readonly seats: readonly SessionSeat[];
  readonly waitingForSeat: number | null;
  /** Whether the room service is reachable. A direct match goes on without it. */
  readonly service: RoomStatus | null;
  /** Why a seat cannot be reached, and what is left to do. */
  readonly obstacle: (Obstacle & { readonly ways: readonly Way[] }) | null;
  readonly match: {
    readonly start: string;
    readonly revision: number;
    /** A move is on its way and not yet signed by everybody. */
    readonly pending: boolean;
    readonly refusals: number;
    readonly result: { readonly winners: readonly number[] } | null;
    readonly ended: 'clash' | 'left' | 'no-result' | null;
    /** This seat is out and only watches. */
    readonly watching: boolean;
    readonly problem: MatchProblem | null;
    /** Local time at which the match ends without a result. */
    readonly deadline: number | null;
    /** The match could go on without this seat, if every other player wants that. */
    readonly removal: {
      readonly seat: number;
      /** Local time from which it is possible. */
      readonly from: number;
      /** The player can choose now. A new snapshot comes when this changes. */
      readonly possible: boolean;
      /** Another player wants to go on and waits for this one's answer. */
      readonly asked: boolean;
      /** This player has chosen to go on. */
      readonly chosen: boolean;
    } | null;
  } | null;
};
export type StartError = 'not-owner' | 'not-ready' | 'match-running';

const RETURN_ONLY_MS = 30_000;
const note = (value: Json): Item => canonicalBytes(value);
const cleanName = (name: string) =>
  name.normalize('NFC').trim().slice(0, NAME_LENGTH).trim();
const { subtle } = globalThis.crypto;

/**
 * One player at one table: the room client, the links and the match. The UI reads `getSnapshot`,
 * and the game runtime gives the rules through `options.game` and sends moves with `act`.
 */
export class Session {
  match: Match | null = null;
  private readonly deps: RoomDeps;
  private readonly clock: Clock;
  private readonly rtc: Rtc | null;
  private readonly database: Database;
  private readonly listeners = new Set<(snapshot: SessionSnapshot) => void>();
  private client: RoomClient | null = null;
  private transport: Transport | null = null;
  private table: { game: string; terms: Terms } | null = null;
  private readonly ready = new Set<number>();
  private wantsReady = false;
  private agreement: Agreement | null = null;
  private starting = false;
  private cancelStart = () => {};
  /** Match id for which a match is being opened or is open. */
  private matchId: string | null = null;
  private serial: Promise<unknown> = Promise.resolve();
  private snapshot: SessionSnapshot;
  private readonly unlinkedSince = new Map<number, number>();
  private cancelReport = () => {};
  private cancelChoice = () => {};
  /** Views that a message to the room was based on. Nothing is said twice about the same view. */
  private returned: unknown = null;
  private readonly told = new Map<number, unknown>();
  /** The player's decision to go on without a seat, and the absence and connection it was sent for. */
  private choice: { readonly match: string; readonly seat: number } | null =
    null;
  private asked = '';
  private readonly wake = () => this.client?.wake();

  constructor(private readonly options: SessionOptions) {
    this.clock = options.clock ?? systemClock;
    this.database = options.database ?? new Database(indexedDB);
    this.rtc =
      options.rtc === undefined
        ? { RTCPeerConnection, iceServers: STUN }
        : options.rtc;
    this.deps = {
      service: options.service,
      seats: seatStore(this.database),
      clock: this.clock,
      locks: options.locks ?? navigator.locks,
      fetch: options.fetch ?? fetch.bind(globalThis),
      WebSocket: options.WebSocket ?? WebSocket,
      mayConnect: () => this.needsRoom(),
    };
    this.snapshot = this.describe();
    globalThis.addEventListener?.('online', this.wake);
    globalThis.document?.addEventListener('visibilitychange', this.wake);
  }

  getSnapshot(): SessionSnapshot {
    return this.snapshot;
  }
  subscribe(listener: (snapshot: SessionSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => this.listeners.delete(listener);
  }

  // --- Room -----------------------------------------------------------------------------------

  /** Rejects with `RoomError`, whose code and `resetAt` say why. */
  async createRoom(input: { playerName: string } & Terms): Promise<Invite> {
    const { playerName, ...terms } = input;
    this.reset();
    this.table = { game: terms.game, terms };
    const client = await RoomClient.create(
      this.deps,
      cleanName(playerName),
      this.hear,
    );
    this.enter(client);
    return client.invite!;
  }

  /** The owner has to let the visitor in. Until then the snapshot has `knockUntil`. */
  joinByCode(input: { code: string; playerName: string }): Promise<void> {
    return this.join({ code: input.code.trim().toUpperCase() }, input);
  }

  joinByInvite(input: {
    roomId: string;
    secret: string;
    playerName: string;
  }): Promise<void> {
    return this.join({ room: input.roomId, secret: input.secret }, input);
  }

  /** After a reload: takes the last seat again, with its match. False if there is none. */
  async resume(room: string | null = null): Promise<boolean> {
    this.reset();
    const client = await RoomClient.resume(this.deps, room, this.hear);
    if (client) this.enter(client);
    return client !== null;
  }

  admit(knock: string, accept: boolean): void {
    this.client?.send({ type: 'admit', knock, accept });
  }
  removeSeat(seat: number): void {
    this.client?.send({ type: 'kick', seat });
  }
  lock(locked: boolean): void {
    this.client?.send({ type: 'lock', locked });
  }
  rotateInvite(): void {
    this.client?.send({ type: 'rotate' });
  }

  setGame(terms: Terms): void {
    if (!this.isOwner) return;
    this.table = { game: terms.game, terms };
    this.ready.clear();
    this.tell();
    this.publish();
  }

  setReady(ready: boolean): void {
    this.wantsReady = ready;
    this.tell();
    this.publish();
  }

  // --- Match ----------------------------------------------------------------------------------

  /** Every seat signs the same START. Returns why it cannot begin, or null if it is on its way. */
  startMatch(): StartError | null {
    const { view } = this;
    if (!view || !this.isOwner || view.hub !== view.you) return 'not-owner';
    if (view.match.start !== null) return 'match-running';
    const others = view.seats.filter(({ seat }) => seat !== view.you);
    if (
      others.length === 0 ||
      !this.table ||
      !others.every(({ seat }) => this.ready.has(seat) && this.isLinked(seat))
    )
      return 'not-ready';
    this.begin();
    return null;
  }

  /** A new match id from the room, then START as before. */
  rematch(): StartError | null {
    if (!this.isOwner) return 'not-owner';
    if (this.match && !this.isOver) return 'match-running';
    this.begin();
    this.client?.send({ type: 'next' });
    return null;
  }

  /** Stores and sends a move. False if this seat cannot move now. */
  act(payload: Json): Promise<boolean> {
    return this.match?.act(payload) ?? Promise.resolve(false);
  }

  /**
   * "Continue without X": asks for it, or agrees when another seat has asked. Only for a choice the
   * player made. False if it is not possible now.
   */
  continueWithoutSeat(): boolean {
    const removal = this.snapshot.match?.removal;
    if (!removal || !this.match) return false;
    if (!removal.possible && this.clock.now() < removal.from) return false;
    this.choice = { match: this.match.start, seat: removal.seat };
    void this.match.agree(removal.seat);
    this.requestRemoval();
    return true;
  }

  retryConnection(): void {
    this.client?.retry();
    this.transport?.retry();
    void this.match?.retry();
  }

  async leaveRoom(): Promise<void> {
    const { client } = this;
    this.reset();
    this.publish();
    await client?.leave();
  }

  /** Lets go of everything. The seat stays and can be resumed. */
  close(): void {
    this.reset();
    this.listeners.clear();
    globalThis.removeEventListener?.('online', this.wake);
    globalThis.document?.removeEventListener('visibilitychange', this.wake);
    void this.database.close();
  }

  // --- Inside ---------------------------------------------------------------------------------

  private get view() {
    return this.client?.view ?? null;
  }
  private get isOwner(): boolean {
    return this.view !== null && this.view.you === this.view.owner;
  }
  private get isOver(): boolean {
    const state = this.match?.state;
    return !state || state.result !== null || state.endReason !== null;
  }
  private get trust() {
    const { room, roomKey, match } = this.view!;
    return { room, roomKey, match: match.id };
  }
  private get port() {
    return webCryptoP256(subtle, this.client!.keys.privateKey);
  }
  private isLinked(seat: number): boolean {
    const path = this.transport?.path(seat);
    return path === 'direct' || path === 'relay';
  }

  /** A phone loses its socket with each change of app. A direct match can wait for the player. */
  private needsRoom(): boolean {
    if (globalThis.navigator?.onLine === false) return false;
    const { view, transport } = this;
    const isDirect =
      this.match !== null &&
      !this.isOver &&
      !!view?.seats.every(
        ({ seat }) =>
          seat === view.you ||
          (view.you !== view.hub && seat !== view.hub) ||
          transport?.path(seat) === 'direct',
      );
    return !isDirect || globalThis.document?.visibilityState !== 'hidden';
  }

  private async join(
    invite: { room: string; secret: string } | { code: string },
    { playerName }: { playerName: string },
  ): Promise<void> {
    this.reset();
    this.enter(
      await RoomClient.join(
        this.deps,
        invite,
        cleanName(playerName),
        this.hear,
      ),
    );
  }

  private enter(client: RoomClient): void {
    this.client = client;
    this.transport = new Transport({
      room: client,
      rtc: this.rtc,
      relay: this.options.relay ?? true,
      clock: this.clock,
      on: {
        linked: (seat) => this.linked(seat),
        unlinked: (seat) => void this.match?.unlinked(seat),
        items: (seat, items) => this.items(seat, items),
        changed: () => this.publish(),
      },
    });
    this.publish();
  }

  private reset(): void {
    this.dropMatch();
    this.transport?.close();
    this.client?.close();
    this.cancelReport();
    this.cancelChoice();
    this.client = null;
    this.transport = null;
    this.table = null;
    this.ready.clear();
    this.wantsReady = false;
    this.unlinkedSince.clear();
    this.told.clear();
    this.choice = null;
    this.asked = '';
    this.early = [];
  }

  private dropMatch(): void {
    this.match?.close();
    this.match = null;
    this.matchId = null;
    this.stopStart();
  }

  /** Events of one client can still arrive after `reset`. Those find no client and do nothing. */
  private readonly hear = (event: RoomEvent): void => {
    const { client, transport } = this;
    if (!client || !transport) return;
    switch (event.type) {
      case 'signal':
        return transport.signal(event.from, event.signal);
      case 'frame':
        return transport.frame(event.bytes);
      case 'evidence':
        void this.match?.proof(event.wire as Item);
        if (!this.match) this.early.push(event.wire as Item);
        return;
      case 'failure':
        transport.failed(event.failure);
        if (event.failure.code === 'unavailable')
          void this.match?.repeatReports();
        return;
      case 'status':
        if (client.status.state === 'stopped') {
          const { reason } = client.status;
          // Another tab has the seat now, or it is gone. Playing on here would only disturb.
          if (!['quota', 'used-up', 'unreachable'].includes(reason)) {
            this.dropMatch();
            transport.close();
          }
        }
        return this.follow();
      case 'view':
      case 'roster':
        return this.follow();
    }
  };
  /** GRANT and BASE certificates that came before the stored match was open. */
  private early: Item[] = [];

  /** Brings links, match and START in line with what the room says now. */
  private follow(): void {
    const { client, transport, view } = this;
    if (client && transport && view) {
      if (this.matchId !== null && this.matchId !== view.match.id) {
        const { starting } = this;
        this.dropMatch();
        this.ready.clear();
        if (starting) this.begin();
        else this.tell();
      }
      transport.update();
      void this.match?.observe({ view, online: client.open });
      if (this.matchId === null) {
        this.matchId = view.match.id;
        this.open(null);
      }
      if (this.starting) this.propose();
      // A choice does not outlive the absence it was about.
      const { choice } = this;
      if (choice && !view.match.away.some(({ seat }) => seat === choice.seat)) {
        this.choice = null;
        void this.match?.agree(null);
      }
      this.requestRemoval();
    }
    this.publish();
  }

  private linked(seat: number): void {
    if (this.match) void this.match.linked(seat);
    else this.transport?.send(new Map([[seat, [note({ hello: 1 })]]]));
    this.tell();
  }

  /** The owner tells everybody the game and who is ready. Guests tell only about themselves. */
  private tell(): void {
    const { view } = this;
    if (!view || view.match.start !== null) return;
    const message =
      this.isOwner && this.table
        ? note({
            table: { ...this.table.terms, ready: [...this.ready].sort() },
          })
        : note({ ready: this.wantsReady });
    this.transport?.send(
      new Map(view.seats.map(({ seat }) => [seat, [message]])),
    );
  }

  private items(from: number, items: readonly Item[]): void {
    if (this.match) {
      if (items.some((item) => readNote(item)?.['hello']))
        this.transport?.send(new Map([[from, [this.certificate!]]]));
      void this.match.items(from, items);
      return;
    }
    for (const item of items) this.setup(from, item);
  }
  private certificate: Item | null = null;

  /** Messages before a match: the table, readiness and the agreement on START. */
  private setup(from: number, item: Item): void {
    const { view } = this;
    if (!view) return;
    const text = readNote(item);
    if (text) {
      const { table, ready, offer } = text;
      if (typeof ready === 'boolean' && this.isOwner) {
        if (this.ready.has(from) !== ready) {
          if (ready) this.ready.add(from);
          else this.ready.delete(from);
          this.tell();
        }
        // This seat reached the new match after the offer was sent.
        const { agreement } = this;
        if (ready && agreement)
          this.transport?.send(
            new Map([[from, [note({ offer: agreement.offer })]]]),
          );
      }
      if (from === view.owner && isTable(table)) {
        const { ready: seats, ...terms } = table;
        this.table = { game: terms.game, terms };
        this.ready.clear();
        for (const seat of seats) this.ready.add(seat);
      }
      if (from === view.owner && offer) void this.vote(from, offer);
      return this.publish();
    }
    const message = parseWire(item)?.payload;
    if (!message) return;
    if ('kind' in message && message.kind === 'START_CERTIFICATE')
      this.open(item);
    else if ('body' in message && message.body.kind === 'START_VOTE')
      void this.count(message as { body: Body<'START_VOTE'>; sig: string });
  }

  // --- START ----------------------------------------------------------------------------------

  private begin(): void {
    this.stopStart();
    this.starting = true;
    this.cancelStart = this.clock.after(AGREE_MS, () => {
      this.stopStart();
      this.publish();
    });
    this.propose();
  }

  private stopStart(): void {
    this.cancelStart();
    this.starting = false;
    this.agreement = null;
  }

  /** Asks again if the roster changed meanwhile, because START names its hash. */
  private propose(): void {
    const { view, client } = this;
    const roster = client?.roster;
    const terms = this.table?.terms;
    if (!view || !roster || !terms || view.match.start !== null) return;
    const others = view.seats.filter(({ seat }) => seat !== view.you);
    if (
      others.length + 1 !== roster.body.members.length ||
      !others.every(({ seat }) => this.isLinked(seat)) ||
      this.agreement?.offer.roster === roster
    )
      return;
    const { trust, port } = this;
    void this.next(async () => {
      if (!this.starting || this.client?.roster !== roster) return;
      if (this.agreement?.offer.roster === roster) return;
      const { you } = view;
      this.agreement = await Agreement.propose(port, trust, roster, you, terms);
      const offer = note({ offer: this.agreement.offer });
      this.transport?.send(new Map(others.map(({ seat }) => [seat, [offer]])));
    });
  }

  private vote(from: number, offer: Json): Promise<unknown> {
    return this.next(async () => {
      const { view, client } = this;
      if (!view || !client || !this.wantsReady || !isOffer(offer)) return;
      const seats = offer.roster.body.members.map(({ seat }) => seat);
      if (!this.options.game(offer.start, view.you, seats)) return;
      const me = { seat: view.you, signingKey: client.signingKey };
      const vote = await voteStart(this.port, this.trust, offer, me, from);
      if (vote) this.transport?.send(new Map([[from, [encodeWire(vote)]]]));
    });
  }

  private count(vote: { body: Body<'START_VOTE'>; sig: string }) {
    return this.next(async () => {
      const certificate = await this.agreement?.add(vote);
      if (!certificate) return;
      const { view } = this;
      this.open(certificate as Item);
      this.transport?.send(
        new Map(view!.seats.map(({ seat }) => [seat, [certificate as Item]])),
      );
    });
  }

  /** Opens the match of a new certificate, or with null the stored one that the room names. */
  private open(received: Item | null): void {
    void this.next(async () => {
      const { view, client } = this;
      if (this.match || !view || !client) return;
      const store = matchStore(this.database);
      let certificate = received;
      if (!certificate) {
        if (view.match.start === null) return;
        const saved = await store.load(view.match.start, Infinity);
        certificate = saved?.certificate ?? null;
      }
      const { trust, port } = this;
      const start =
        certificate && (await verifyStart(port, trust, certificate));
      if (!certificate || !start) return;
      if (view.match.start !== null && view.match.start !== start.id) return;
      const { roster } = start.message;
      const seats = roster.body.members.map(({ seat }) => seat);
      const game = this.options.game(start.message.start, view.you, seats);
      if (!game || !seats.includes(view.you)) return;
      const match = await Match.open({
        start,
        certificate,
        seat: view.you,
        port,
        trust,
        store,
        locks: this.deps.locks,
        game,
        clock: this.clock,
        peers: {
          send: (batch) => this.transport?.send(batch),
          report: (wire) => client.sendWire(wire),
          ask: () => client.send({ type: 'state', match: null }),
          changed: () => this.publish(),
        },
      });
      if (this.client !== client || this.view?.match.id !== trust.match)
        return match.close();
      this.stopStart();
      this.match = match;
      this.certificate = certificate;
      for (const { seat } of this.view.seats)
        if (this.isLinked(seat)) void match.linked(seat);
      for (const wire of this.early.splice(0)) void match.proof(wire);
      void match.observe({ view: this.view, online: client.open });
      this.publish();
    });
  }

  private next(work: () => Promise<void>): Promise<unknown> {
    // A failed step, such as a full disk, leaves the table as it was. The player can try again.
    this.serial = this.serial.then(work).catch(() => undefined);
    return this.serial;
  }

  // --- Absence --------------------------------------------------------------------------------

  /** Tells the room who is missing, and that this seat is back. One-shot timers only. */
  private reportAbsence(): void {
    const { view, client, match } = this;
    this.cancelReport();
    if (!view || !client?.open || !match || this.isOver) return;
    if (view.match.start !== match.start || view.match.ended) return;
    const members = view.match.epoch?.members ?? [];
    const { away, removal } = view.match;
    if (!members.includes(view.you)) return;
    const isHub = view.you === view.hub;
    const mine = away.some(({ seat }) => seat === view.you);
    const others = isHub
      ? members.filter((seat) => seat !== view.you)
      : [view.hub];
    if (removal?.seat === view.you) return;
    if (
      mine &&
      this.returned !== view &&
      others.some((s) => this.isLinked(s)) &&
      client.send({ type: 'return' })
    )
      this.returned = view;
    const now = this.clock.now();
    let next = Infinity;
    for (const seat of others) {
      if (this.isLinked(seat)) {
        this.unlinkedSince.delete(seat);
        continue;
      }
      if (!this.unlinkedSince.has(seat)) this.unlinkedSince.set(seat, now);
      if (mine || removal?.seat === seat) continue;
      if (away.some((item) => item.seat === seat)) continue;
      const online = view.seats.some((s) => s.seat === seat && s.online);
      const wait = !isHub && online ? DOUBT_MS : REPORT_MS;
      const due = this.unlinkedSince.get(seat)! + wait;
      // The answer is a new view with this seat in `away`.
      if (this.told.get(seat) === view) continue;
      if (due <= now) {
        if (client.send({ type: 'missing', seat })) this.told.set(seat, view);
      } else next = Math.min(next, due);
    }
    if (next < Infinity)
      this.cancelReport = this.clock.after(next - now, () =>
        this.reportAbsence(),
      );
  }

  /** Once per connection, and only while the room would accept it. */
  private requestRemoval(): void {
    const { choice, client, match, view } = this;
    if (!choice || !client?.open || !match || !view || this.isOver) return;
    const { away, removal, start, epoch } = view.match;
    if (choice.match !== start || match.state.consent) return;
    const connection = view.seats.find(
      ({ seat }) => seat === view.you,
    )?.connection;
    const [absent] = away;
    if (
      removal ||
      away.length !== 1 ||
      absent!.seat !== choice.seat ||
      absent!.asked.includes(view.you) ||
      !epoch?.open
    )
      return;
    const request = `${connection} ${absent!.since}`;
    if (this.asked === request) return;
    if (client.send({ type: 'remove', seat: choice.seat }))
      this.asked = request;
  }

  // --- Snapshot -------------------------------------------------------------------------------

  private publish(): void {
    this.reportAbsence();
    const next = this.describe();
    this.cancelChoice();
    const removal = next.match?.removal;
    if (removal && !removal.possible)
      this.cancelChoice = this.clock.after(
        removal.from - this.clock.now(),
        () => this.publish(),
      );
    if (same(next, this.snapshot)) return;
    this.snapshot = next;
    for (const listener of this.listeners) listener(next);
  }

  private describe(): SessionSnapshot {
    const { client, view, transport } = this;
    const state = this.match?.state ?? null;
    const others = !view
      ? []
      : view.you === view.hub
        ? view.seats.map(({ seat }) => seat).filter((s) => s !== view.you)
        : [view.hub];
    const paths = others.map((seat): Path => transport?.path(seat) ?? 'down');
    const blockedSeat = others.find((_, index) => paths[index] === 'down');
    const obstacle =
      blockedSeat === undefined
        ? null
        : (transport?.obstacle(blockedSeat) ?? null);
    const status = client?.status ?? null;
    const absent = state?.absent[0] ?? null;
    const over = this.match !== null && this.isOver;
    const paused = state?.phase === 'paused' || state?.phase === 'recovering';
    const mode =
      obstacle?.reason === 'quota' ||
      obstacle?.reason === 'used-up' ||
      (!this.match &&
        status !== null &&
        'reason' in status &&
        (status.reason === 'quota' || status.reason === 'used-up'))
        ? 'quota-exhausted'
        : obstacle?.reason === 'relay-off'
          ? 'relay-disabled'
          : paused && !over
            ? 'paused'
            : paths.some((path) => path === 'connecting' || path === 'down') ||
                others.some((seat) => transport?.interrupted(seat))
              ? 'reconnecting'
              : paths.includes('relay')
                ? 'relay'
                : 'direct';
    return {
      mode,
      matchStatus: !client
        ? 'idle'
        : !this.match
          ? 'lobby'
          : over
            ? 'finished'
            : paused
              ? 'paused'
              : 'playing',
      room: client?.room ?? null,
      invite: client?.invite ?? null,
      knocks: view?.knocks ?? [],
      knockUntil: client?.knockUntil ?? null,
      locked: view?.locked ?? false,
      gameId: this.table?.game ?? this.match?.game ?? null,
      settings: this.table?.terms.settings ?? null,
      seats: (view?.seats ?? []).map(({ seat, name, online }) => ({
        id: 'seat-' + seat,
        seat,
        name,
        role: seat === view!.owner ? 'host' : 'guest',
        ready:
          seat === view!.owner ||
          (seat === view!.you ? this.wantsReady : this.ready.has(seat)),
        connected:
          seat === view!.you ||
          (others.includes(seat) ? this.isLinked(seat) : online),
        isLocal: seat === view!.you,
      })),
      waitingForSeat: absent,
      service: status,
      obstacle: obstacle && { ...obstacle, ways: ['retry', 'manual', 'local'] },
      match: this.match && state && this.describeMatch(this.match),
    };
  }

  private describeMatch(match: Match): SessionSnapshot['match'] {
    const { state } = match;
    const { absent, removable, consent, phase, information } = state;
    const members = state.epochs.at(-1)!.members;
    const missing = removable ?? (absent.length === 1 ? absent[0]! : null);
    const from = missing === null ? 0 : match.since(missing) + RETURN_ONLY_MS;
    const asked =
      removable !== null ||
      !!this.view?.match.away.some(
        ({ seat, asked }) =>
          seat === missing && asked.some((s) => s !== this.view!.you),
      );
    const removal =
      phase === 'paused' &&
      missing !== null &&
      information === 'open' &&
      members.length >= 3 &&
      !consent
        ? {
            seat: missing,
            from,
            possible: asked || this.clock.now() >= from,
            asked,
            chosen: this.choice?.seat === missing,
          }
        : null;
    return {
      start: match.start,
      revision: state.head.revision,
      pending: match.action !== null || state.localVote !== null,
      refusals: match.refusals,
      result: state.result,
      ended:
        state.result || !state.endReason
          ? null
          : state.endReason === 'clash'
            ? 'clash'
            : this.view?.match.ended === 'left'
              ? 'left'
              : 'no-result',
      watching: phase === 'removed',
      problem: match.problem,
      deadline: match.deadline,
      removal,
    };
  }
}

const same = (a: SessionSnapshot, b: SessionSnapshot): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

function isTable(value: Json | undefined): value is Terms & {
  readonly ready: readonly number[];
} {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    return false;
  const { game, rules, information, ready } = value as Record<string, Json>;
  return (
    typeof game === 'string' &&
    typeof rules === 'number' &&
    (information === 'open' || information === 'hidden') &&
    Array.isArray(ready) &&
    ready.every((seat) => typeof seat === 'number')
  );
}

/** Shape only as far as it is read before `voteStart` checks hashes and signatures. */
function isOffer(value: Json): value is Json & Offer {
  try {
    const { start, roster } = value as unknown as Offer;
    canonical(start);
    return (
      typeof start.game === 'string' &&
      roster.body.members.every(({ seat }) => typeof seat === 'number')
    );
  } catch {
    return false;
  }
}

export type { RoomErrorCode };
export { RoomError };
