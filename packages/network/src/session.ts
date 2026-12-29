import { canonical, canonicalBytes } from '@masa/game-engine';
import type { Json } from '@masa/game-sdk';
import {
  Agreement,
  RoomClient,
  RoomError,
  seatStore,
  systemClock,
  Database,
  onlyTerms,
  sameTerms,
  verifyStart,
  voteStart,
  voteStore,
} from '@masa/lobby';
import type {
  Accepted,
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
import { CHAT, Chat } from './chat';
import type { ChatLine } from './chat';
import type { Rtc } from './link';
import { Match, readNote, STALL } from './match';
import type { Game, MatchProblem } from './match';
import type { Item } from './packet';
import { matchStore } from './store';
import { Transport } from './transport';
import type { Obstacle, Path } from './transport';

export type { ChatLine } from './chat';

/** Free, without an account, so nothing can be billed (ADR-0006). */
export const STUN: readonly RTCIceServer[] = [
  { urls: 'stun:stun.cloudflare.com:3478' },
];
/** A blink is not reported: every report and every return costs the room a row. */
const REPORT_MS = 3_000;
/** A guest lets the hub speak first, unless the hub itself is offline. */
const DOUBT_MS = 8_000;
/** If a seat says that it is back and still cannot be reached, each report waits this much longer. */
const REPORTS = { factor: 4, most: 3 };
/** After an error of the room that will pass. `rate` counts over several minutes. */
const AGAIN_MS = { unavailable: 8_000, rate: 120_000 } as const;
/** A seat gets the START certificate again after this time, then after twice as long and so on. */
const GREET = { ms: 2_000, most: 32_000 };
/** Evidence from the room that waits for the stored match. */
const EARLY = 16;
const AGREE_MS = 15_000;
/** After a fast match over the relay a page may hold its messages back for a whole minute. */
const AGREE_RELAY_MS = 75_000;
const NAME_LENGTH = 24;
/**
 * What one seat may have waiting here, with what each item and each packet costs besides its bytes.
 * A stored match of an honest hub comes in packets that are nearly full. Whatever is dropped is
 * asked for again like anything else that got lost.
 */
const WAITING = { bytes: 8 * 1_048_576, item: 256, packet: 1_024 };
/** Time for the guests to open a match that the owner could not store. */
const REOPEN_MS = 1500;

export type SessionNotice =
  /** The START was not agreed in time. It can be asked for again. */
  | 'start-timeout'
  /** The room refused a change because there were too many. */
  | 'rate';

/** Without `rtc` the browser's own is used. Null never connects directly. */
export type LinkChoice = {
  readonly rtc?: Rtc | null;
  /** The player's own choice, see the settings screen. */
  readonly relay?: boolean;
};
const linkOf = ({ rtc, relay = true }: LinkChoice) => ({
  rtc: rtc === undefined ? { RTCPeerConnection, iceServers: STUN } : rtc,
  relay,
});

export type SessionOptions = LinkChoice & {
  readonly service: string;
  readonly onChat?: (line: ChatLine | null) => void;
  /** Something the player asked for came to nothing, and no snapshot shows it. */
  readonly onNotice?: (notice: SessionNotice) => void;
  /** Rules of a match, or null if this browser does not know the game or its settings. */
  readonly game: (
    start: Start,
    seat: number,
    seats: readonly number[],
  ) => Game | null;
  /** Replaceable for tests. Everything defaults to the browser. */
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
  /** Not reached yet since this player came or this page was opened. Nothing got lost. */
  readonly joining: boolean;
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
  /** The code this visitor came with, if any. */
  readonly code: string | null;
  /** Set while the owner has not answered this visitor's knock. */
  readonly knockUntil: number | null;
  /** Nobody else can join. */
  readonly locked: boolean;
  readonly gameId: string | null;
  readonly settings: Json;
  readonly seats: readonly SessionSeat[];
  readonly waitingForSeat: number | null;
  /** The owner has asked for the start, and not everybody has agreed yet. */
  readonly starting: boolean;
  /** The others play a match that began without this seat. */
  readonly visiting: boolean;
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
    /**
     * This page has asked these seats several times and still has no answer. They are connected, and
     * the match waits for them without an end. The player can call `retryConnection`, the owner can
     * remove the seat, and everybody can leave. `since` is local time.
     */
    readonly stalled: {
      readonly seats: readonly number[];
      readonly since: number;
    } | null;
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
/** Nothing of this can be seen, and the room refuses a name that has it. */
const UNSEEN =
  /[\u034f\p{Cc}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\u00ad\u061c\u115f\u1160\u180e\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\u2800\u3164\ufeff\uffa0\ufff9-\ufffb]/gu;
/** As the room wants it. A character that does not fit is left out, never cut in half. */
function cleanName(name: string): string {
  const text = name.replace(/\s+/g, ' ').replace(UNSEEN, '').normalize('NFC');
  let short = '';
  for (const { segment } of new Intl.Segmenter().segment(text.trim())) {
    if (short.length + segment.length > NAME_LENGTH) break;
    short += segment;
  }
  return short.trim();
}
const { subtle } = globalThis.crypto;

/**
 * One player at one table: the room client, the links and the match. The UI reads `getSnapshot`,
 * and the game runtime gives the rules through `options.game` and sends moves with `act`.
 */
export class Session {
  match: Match | null = null;
  private readonly deps: RoomDeps;
  private readonly clock: Clock;
  private link: { readonly rtc: Rtc | null; readonly relay: boolean };
  private readonly database: Database;
  private readonly listeners = new Set<(snapshot: SessionSnapshot) => void>();
  private client: RoomClient | null = null;
  private transport: Transport | null = null;
  private table: { game: string; terms: Terms } | null = null;
  private readonly ready = new Set<number>();
  /** The terms this player said yes to. Other terms or another match need another yes. */
  private accepted: (Accepted & { readonly match: string }) | null = null;
  /** Everybody has signed and the match is opening. It is too late for other terms. */
  private isCertified = false;
  private agreement: Agreement | null = null;
  private starting = false;
  private renewed = false;
  private cancelStart = () => {};
  /** Match id for which a match is being opened or is open. */
  private matchId: string | null = null;
  private serial: Promise<unknown> = Promise.resolve();
  private snapshot: SessionSnapshot;
  /** Seats this page has reached since their player came. */
  private readonly arrived = new Set<number>();
  /** The table before a reload, until the room says whether it is still wanted. */
  private kept: Terms | null = null;
  private readonly unlinkedSince = new Map<number, number>();
  private cancelReport = () => {};
  private cancelChoice = () => {};
  private cancelAgain = () => {};
  private wasQuiet = false;
  /** The absence of this seat, and the connection, for which it has said that it is back. */
  private returned = '';
  private readonly reports = new Map<number, { count: number; at: number }>();
  /** The player's decision to go on without a seat. It holds for one absence only. */
  private choice: {
    readonly match: string;
    readonly seat: number;
    readonly since: number;
  } | null = null;
  /** The absence and connection it was sent for. */
  private asked = '';
  /** Seats that asked for the START while this page was still loading it. */
  private readonly visitors = new Set<number>();
  /** Links to players that the match uses, and links it does not know of. */
  private readonly met = new Set<number>();
  private readonly unmet = new Set<number>();
  private readonly greeted = new Map<number, { count: number; at: number }>();
  private search = { tries: 0, armed: false, cancel: () => {} };
  private readonly wake = () => this.client?.wake();

  constructor(private readonly options: SessionOptions) {
    this.clock = options.clock ?? systemClock;
    this.database = options.database ?? new Database(indexedDB);
    this.link = linkOf(options);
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

  /**
   * After a reload: takes the last seat again, with its match. False if there is none. `table` gives
   * what an owner had on the table of a room. It counts only while no match has begun.
   */
  async resume(
    room: string | null = null,
    table?: (room: string) => Promise<Terms | null>,
  ): Promise<boolean> {
    this.reset();
    const client = await RoomClient.resume(this.deps, room, this.hear);
    if (!client) return false;
    this.enter(client);
    const kept = await table?.(client.room).catch(() => null);
    if (kept && this.client === client) {
      this.kept = kept;
      this.follow();
    }
    return true;
  }

  /** These say false if the room cannot hear it now. Nothing is kept for later. */
  admit(knock: string, accept: boolean): boolean {
    return this.client?.send({ type: 'admit', knock, accept }) ?? false;
  }
  removeSeat(seat: number): boolean {
    return this.client?.send({ type: 'kick', seat }) ?? false;
  }
  lock(locked: boolean): boolean {
    return this.client?.send({ type: 'lock', locked }) ?? false;
  }
  rotateInvite(): boolean {
    return this.client?.send({ type: 'rotate' }) ?? false;
  }

  setGame(terms: Terms): void {
    if (!this.isOwner) return;
    this.table = { game: terms.game, terms };
    this.ready.clear();
    // A start with the old terms must not come through any more.
    this.stopStart();
    this.tell();
    this.publish();
  }

  /** Yes to the terms that the table shows now. Before there are any, nobody can say yes. */
  setReady(ready: boolean): void {
    const { table, view } = this;
    this.accepted =
      ready && table && view
        ? {
            terms: table.terms,
            authority: view.owner,
            match: view.match.id,
          }
        : null;
    this.tell();
    this.publish();
  }

  // --- Match ----------------------------------------------------------------------------------

  /** Every seat signs the same START. Returns why it cannot begin, or null if it is on its way. */
  startMatch(): StartError | null {
    const { view } = this;
    if (!view || !this.isOwner || view.hub !== view.you) return 'not-owner';
    if (view.match.start !== null || this.isCertified) return 'match-running';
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

  /** Return to the table with fresh terms. A different first player also needs fresh consent. */
  nextGame(terms: Terms): StartError | null {
    if (!this.isOwner) return 'not-owner';
    if (this.isCertified || (this.match && !this.isOver))
      return 'match-running';
    this.setGame(terms);
    if (this.view?.match.start) this.client?.send({ type: 'next' });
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
    const absent = this.view?.match.away.find(
      ({ seat }) => seat === removal.seat,
    );
    // The room has to know of the absence, or there is nothing yet to decide about.
    if (!absent) return false;
    const { seat, since } = absent;
    this.choice = { match: this.match.start, seat, since };
    void this.match.agree(seat);
    this.requestRemoval();
    this.publish();
    return true;
  }

  /** The player's choice of connection has changed. It holds at once, also for an open table. */
  chooseLink(choice: LinkChoice): void {
    this.link = linkOf(choice);
    this.transport?.choose(this.link);
  }

  retryConnection(): void {
    this.client?.retry();
    this.transport?.retry();
    void this.match?.retry();
  }

  async leaveRoom(): Promise<void> {
    const { client } = this;
    // It closes its connection itself, after the room has heard the goodbye.
    this.client = null;
    const left = client?.leave();
    this.reset();
    this.publish();
    await left;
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
      ...this.link,
      clock: this.clock,
      on: {
        linked: (seat) => this.linked(seat),
        unlinked: (seat) => {
          this.unmet.delete(seat);
          this.met.delete(seat);
          void this.match?.unlinked(seat);
        },
        items: (seat, items) => this.items(seat, items),
        changed: () => this.publish(),
      },
    });
    this.publish();
  }

  private chat = new Chat();

  say(text: string): boolean {
    return !!this.view && this.line(this.view.you, text);
  }

  private line(from: number, input: Item | string): boolean {
    const { view, transport } = this;
    if (!view || !transport) return false;
    const line = this.chat.accept(
      view,
      from,
      input,
      this.clock.now(),
      (seat, item) => transport.chat(seat, item),
    );
    if (line) this.options.onChat?.(line);
    return !!line;
  }

  private reset(): void {
    this.chat = new Chat();
    this.options.onChat?.(null);
    this.dropMatch();
    this.transport?.close();
    this.client?.close();
    this.cancelReport();
    this.cancelChoice();
    this.cancelAgain();
    this.client = null;
    this.transport = null;
    this.table = null;
    this.kept = null;
    this.arrived.clear();
    this.ready.clear();
    this.accepted = null;
    this.wasQuiet = false;
    this.unlinkedSince.clear();
    this.reports.clear();
    this.returned = '';
    this.choice = null;
    this.asked = '';
  }

  private dropMatch(): void {
    this.match?.close();
    this.match = null;
    this.matchId = null;
    this.early = [];
    this.visitors.clear();
    this.met.clear();
    this.unmet.clear();
    this.greeted.clear();
    this.stopSearch();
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
        if (this.match) void this.match.proof(event.wire as Item);
        else if (this.early.length < EARLY) this.early.push(event.wire as Item);
        return;
      case 'failure':
        transport.failed(event.failure);
        if (event.failure.code === 'rate') this.options.onNotice?.('rate');
        if (event.failure.code === 'unavailable')
          void this.match?.repeatReports();
        if (
          event.failure.code === 'unavailable' ||
          event.failure.code === 'rate'
        )
          this.sayAgain(AGAIN_MS[event.failure.code]);
        return;
      case 'status':
        if (client.status.state === 'quiet') this.wasQuiet = true;
        else if (client.status.state === 'open' && this.wasQuiet) {
          this.wasQuiet = false;
          this.repeat();
        }
        if (client.status.state === 'stopped') {
          const { reason } = client.status;
          // Another tab has the seat now, or it is gone. Playing on here would only disturb.
          if (!['quota', 'used-up', 'unreachable'].includes(reason)) {
            this.dropMatch();
            transport.close();
            this.options.onChat?.(null);
          }
        }
        return this.follow();
      case 'view':
      case 'roster':
        if (this.match) this.meet(this.match);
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
        this.dropMatch();
        // The table for a new match may have a different first player. Don't let a guest
        // press Ready against the previous terms while the new ones are in flight.
        if (!this.isOwner) this.table = null;
        this.ready.clear();
        // A yes was for one match. The next one needs its own.
        this.accepted = null;
        // The owner's table may have come before this match, so a guest asks for it.
        this.tell(!this.isOwner);
      }
      transport.update();
      for (const seat of this.arrived)
        if (!view.seats.some((item) => item.seat === seat))
          this.arrived.delete(seat);
      // Before the match hears of a new absence: the choice was about the last one.
      const { choice, accepted } = this;
      if (
        choice &&
        !view.match.away.some(
          ({ seat, since }) => seat === choice.seat && since === choice.since,
        )
      ) {
        this.choice = null;
        void this.match?.agree(null);
      }
      if (accepted && accepted.authority !== view.owner) this.accepted = null;
      void this.match?.observe({ view, online: client.open });
      if (this.matchId === null) {
        this.matchId = view.match.id;
        this.open(null);
      }
      const { kept } = this;
      if (kept) {
        this.kept = null;
        if (!this.table && !this.match && view.match.start === null)
          this.setGame(kept);
      }
      if (this.starting) this.propose();
      this.requestRemoval();
    }
    this.publish();
  }

  /**
   * Whether the player of the START still sits there. Null while the room has not sent the roster of
   * this connection. Without a room nobody can change seats.
   */
  private isPlayer(match: Match, seat: number): boolean | null {
    const roster = this.client?.roster;
    if (!roster) return null;
    const { members } = roster.body;
    const member = members.find((item) => item.seat === seat);
    const current = this.view?.seats.find((item) => item.seat === seat);
    return (
      member !== undefined &&
      current !== undefined &&
      member.connectionGeneration === current.connection &&
      match.isPlayer(member)
    );
  }

  /** The match talks to its own players only, also if a seat got a new one meanwhile. */
  private meet(match: Match): void {
    for (const { seat } of this.view?.seats ?? []) {
      const isPlayer = this.isPlayer(match, seat);
      if (isPlayer === false && this.met.delete(seat)) {
        this.unmet.add(seat);
        void match.unlinked(seat);
      }
      if (isPlayer && this.unmet.delete(seat)) {
        this.met.add(seat);
        void match.linked(seat);
      }
    }
    for (const seat of [...this.visitors])
      if (this.isPlayer(match, seat) !== null) {
        this.visitors.delete(seat);
        this.greet(seat);
      }
  }

  private linked(seat: number): void {
    this.arrived.add(seat);
    this.greeted.delete(seat);
    this.stopSearch();
    this.unmet.add(seat);
    if (this.match) this.meet(this.match);
    else this.transport?.send(new Map([[seat, [note({ hello: 1 })]]]));
    this.tell();
  }

  /** The START certificate for a player who does not have it. */
  private greet(seat: number): void {
    const { match, certificate, greeted } = this;
    if (!match || !certificate) {
      if (this.view?.match.start) this.visitors.add(seat);
      return;
    }
    const isPlayer = this.isPlayer(match, seat);
    // The roster says it in a moment.
    if (isPlayer === null) this.visitors.add(seat);
    if (!isPlayer) return;
    const now = this.clock.now();
    const last = greeted.get(seat);
    if (
      last &&
      now - last.at < Math.min(GREET.most, GREET.ms * 2 ** last.count)
    )
      return;
    greeted.set(seat, { count: (last?.count ?? -1) + 1, at: now });
    this.transport?.send(new Map([[seat, [certificate]]]));
  }

  /** The rule of `STALL` for a page that should have a match and does not. */
  private searchStart(): void {
    const { view, search } = this;
    const isMissing =
      !this.match &&
      view !== null &&
      view.match.start !== null &&
      !view.match.ended &&
      view.match.epoch?.members.includes(view.you) === true;
    if (!isMissing) return this.stopSearch();
    if (search.armed || search.tries >= STALL.tries) return;
    search.armed = true;
    search.cancel = this.clock.after(STALL.ms * 2 ** search.tries, () => {
      search.armed = false;
      search.tries++;
      this.open(null);
      const seats = view.seats.map(({ seat }) => seat);
      const hello = [note({ hello: 1 })];
      this.transport?.send(
        new Map(
          seats.filter((s) => this.isLinked(s)).map((seat) => [seat, hello]),
        ),
      );
      this.searchStart();
    });
  }
  private stopSearch(): void {
    this.search.cancel();
    this.search = { tries: 0, armed: false, cancel: () => {} };
  }

  private sayAgain(ms: number): void {
    this.cancelAgain();
    this.cancelAgain = this.clock.after(ms, () => {
      this.repeat();
    });
  }
  /** What the room did not take is still owed to it. */
  private repeat(): void {
    this.returned = '';
    this.asked = '';
    void this.match?.repeatReports();
    this.requestRemoval();
    this.publish();
  }

  /** The owner tells everybody the game and who is ready. Guests tell only about themselves. */
  private tell(asks = false, to: number | null = null): void {
    const { view } = this;
    if (!view || view.match.start !== null) return;
    const message =
      this.isOwner && this.table
        ? note({
            table: { ...this.table.terms, ready: [...this.ready].sort() },
          })
        : // With the terms, so that a yes to old ones does not count for new ones.
          note({
            ready: this.accepted ?? false,
            ...(asks && { table: null }),
          });
    this.transport?.send(
      new Map(
        view.seats
          .filter(({ seat }) => to === null || seat === to)
          .map(({ seat }) => [seat, [message]]),
      ),
    );
  }

  private items(from: number, batch: readonly Item[]): void {
    // Dispatch game items first, even if a sender put chat first on the wire.
    const items = batch.filter((item) => item[0] !== CHAT);
    if (items.length) this.queueItems(from, items);
    if (items.length === batch.length) return;
    let left = 8;
    for (const item of batch) {
      if (item[0] !== CHAT) continue;
      this.line(from, item);
      if (--left === 0) break;
    }
  }

  /** Bytes of each seat that wait for the match or for the agreement on START. */
  private readonly waiting = new Map<number, number>();

  /** A direct link brings items faster than they can be checked, and nothing else holds them back. */
  private queueItems(from: number, items: readonly Item[]): void {
    const { waiting } = this;
    const cost = items.reduce(
      (sum, { length }) => sum + length + WAITING.item,
      WAITING.packet,
    );
    const before = waiting.get(from) ?? 0;
    if (before + cost > WAITING.bytes) return;
    waiting.set(from, before + cost);
    const done = () => {
      const left = waiting.get(from)! - cost;
      if (left > 0) waiting.set(from, left);
      else waiting.delete(from);
    };
    this.gameItems(from, items).then(done, done);
  }

  /** Resolves when none of these items waits any more. */
  private gameItems(from: number, items: readonly Item[]): Promise<unknown> {
    if (this.match) {
      if (items.some((item) => readNote(item)?.['hello'])) this.greet(from);
      return this.match.items(from, items);
    }
    for (const item of items)
      try {
        this.setup(from, item);
      } catch {
        // Not a value that a correct page would send. The next items still count.
      }
    return this.serial;
  }
  private certificate: Item | null = null;

  /** Messages before a match: the table, readiness and the agreement on START. */
  private setup(from: number, item: Item): void {
    const { view } = this;
    if (!view) return;
    const text = readNote(item);
    if (text) {
      const { table, ready: yes, offer, hello } = text;
      if (hello) this.greet(from);
      if (yes !== undefined && this.isOwner && this.table) {
        const { terms } = this.table;
        const own = {
          terms: onlyTerms(terms),
          authority: view.you,
          match: view.match.id,
        };
        const ready = canonical(yes) === canonical(own);
        if (this.ready.has(from) !== ready) {
          if (ready) this.ready.add(from);
          else this.ready.delete(from);
          this.tell();
        } else if (table === null) this.tell(false, from);
        // This seat reached the new match after the offer was sent.
        const { agreement } = this;
        if (ready && agreement)
          this.transport?.send(
            new Map([[from, [note({ offer: agreement.offer })]]]),
          );
      }
      if (from === view.owner && isTable(table)) {
        const { ready: seats } = table;
        const terms = onlyTerms(table);
        this.table = { game: terms.game, terms };
        const { accepted } = this;
        if (accepted && !sameTerms(accepted.terms, terms)) {
          this.accepted = null;
          this.tell();
        } else if (accepted && !seats.includes(view.you)) {
          // The owner does not know of the yes, after a reload for example.
          this.tell();
        }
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
    this.renewed = false;
    const isRelayed = this.view?.seats.some(
      ({ seat }) => this.transport?.path(seat) === 'relay',
    );
    const wait = isRelayed ? AGREE_RELAY_MS : AGREE_MS;
    this.cancelStart = this.clock.after(wait, () => {
      if (this.isCertified) return;
      this.stopStart();
      this.publish();
      this.options.onNotice?.('start-timeout');
    });
    this.propose();
    this.publish();
  }

  private stopStart(): void {
    this.isCertified = false;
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
      const votes = voteStore(this.database);
      this.agreement = await Agreement.propose(
        port,
        trust,
        roster,
        you,
        terms,
        votes,
      );
      if (!this.agreement) {
        // An earlier start with other terms was signed and not finished. The next roster is free.
        if (!this.renewed) await client.renew();
        this.renewed = true;
        return;
      }
      const offer = note({ offer: this.agreement.offer });
      this.transport?.send(new Map(others.map(({ seat }) => [seat, [offer]])));
    });
  }

  private vote(from: number, offer: Json): Promise<unknown> {
    return this.next(async () => {
      const { view, client } = this;
      const { accepted } = this;
      if (!view || !client || !accepted || !isOffer(offer)) return;
      if (from !== accepted.authority || accepted.match !== view.match.id)
        return;
      const seats = offer.roster.body.members.map(({ seat }) => seat);
      if (!this.options.game(offer.start, view.you, seats)) return;
      const me = { seat: view.you, signingKey: client.signingKey };
      const vote = await voteStart(
        this.port,
        this.trust,
        offer,
        me,
        accepted,
        voteStore(this.database),
      );
      if (vote) this.transport?.send(new Map([[from, [encodeWire(vote)]]]));
    });
  }

  private count(vote: { body: Body<'START_VOTE'>; sig: string }) {
    return this.next(async () => {
      const { agreement } = this;
      const certificate = await agreement?.add(vote);
      // Other terms may have ended this start while the signature was checked.
      if (!certificate || agreement !== this.agreement) return;
      this.isCertified = true;
      const { view } = this;
      this.open(certificate as Item, true);
      this.transport?.send(
        new Map(view!.seats.map(({ seat }) => [seat, [certificate as Item]])),
      );
    });
  }

  /** Opens the match of a new certificate, or with null the stored one that the room names. */
  private open(received: Item | null, own = false): void {
    void this.next(() =>
      this.enterMatch(received).finally(() => {
        // Only for the certificate of `count`: a guest can send a broken one at any time.
        if (!own || !this.isCertified) return;
        this.stopStart();
        // It could not be opened here, but the guests play. Once they do, their answer brings it again.
        this.cancelStart = this.clock.after(REOPEN_MS, () => {
          if (this.match || !this.view) return;
          this.transport?.send(
            new Map(
              this.view.seats.map(({ seat }) => [seat, [note({ hello: 1 })]]),
            ),
          );
        });
      }),
    );
  }

  private async enterMatch(received: Item | null): Promise<void> {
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
    const start = certificate && (await verifyStart(port, trust, certificate));
    if (!certificate || !start) return;
    if (view.match.start !== null && view.match.start !== start.id) return;
    const { roster } = start.message;
    const seats = roster.body.members.map(({ seat }) => seat);
    const game = this.options.game(start.message.start, view.you, seats);
    // The number alone is not enough: this browser may have a new seat with an old number.
    const isMine = roster.body.members.some(
      ({ seat, signingKey }) =>
        seat === view.you && signingKey === client.signingKey,
    );
    if (!game || !isMine) return;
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
        later: (seat, source) => this.transport?.later(seat, source),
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
    this.stopSearch();
    // A reloaded page knows the terms from here, and a rematch needs them.
    const terms = onlyTerms(start.message.start);
    this.table ??= { game: terms.game, terms };
    for (const { seat } of this.view.seats)
      if (this.isLinked(seat)) this.unmet.add(seat);
    this.meet(match);
    for (const wire of this.early.splice(0)) void match.proof(wire);
    void match.observe({ view: this.view, online: client.open });
    this.publish();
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
    const mine = away.find(({ seat }) => seat === view.you);
    const others = isHub
      ? members.filter((seat) => seat !== view.you)
      : [view.hub];
    if (removal?.seat === view.you) return;
    // Also without a link: the room asks whether this seat is here, not whom it can reach.
    if (mine) {
      const absence = `${this.connection} ${mine.since}`;
      if (this.returned !== absence && client.send({ type: 'return' }))
        this.returned = absence;
    }
    const now = this.clock.now();
    let next = Infinity;
    for (const seat of others) {
      if (this.isLinked(seat)) {
        this.unlinkedSince.delete(seat);
        this.reports.delete(seat);
        continue;
      }
      if (!this.unlinkedSince.has(seat)) this.unlinkedSince.set(seat, now);
      if (mine || removal?.seat === seat) continue;
      if (away.some((item) => item.seat === seat)) continue;
      const online = view.seats.some((s) => s.seat === seat && s.online);
      const wait = !isHub && online ? DOUBT_MS : REPORT_MS;
      const last = this.reports.get(seat) ?? { count: 0, at: 0 };
      // An online seat has said that it is back. A lost connection is news each time.
      const count = online ? last.count : Math.min(last.count, 1);
      if (count >= REPORTS.most) continue;
      const due =
        count === 0
          ? this.unlinkedSince.get(seat)! + wait
          : last.at + wait * (online ? REPORTS.factor ** count : 1);
      if (due > now) next = Math.min(next, due);
      else if (client.send({ type: 'missing', seat })) {
        this.reports.set(seat, { count: last.count + 1, at: now });
        next = Math.min(next, now + wait * REPORTS.factor ** (last.count + 1));
      }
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
    const [absent] = away;
    if (
      removal ||
      away.length !== 1 ||
      absent!.seat !== choice.seat ||
      absent!.since !== choice.since ||
      absent!.asked.includes(view.you) ||
      !epoch?.open
    )
      return;
    const request = `${this.connection} ${absent!.since}`;
    if (this.asked === request) return;
    if (client.send({ type: 'remove', seat: choice.seat }))
      this.asked = request;
  }

  /** Number of this seat's connection to the room. */
  private get connection(): number | undefined {
    const { view } = this;
    return view?.seats.find(({ seat }) => seat === view.you)?.connection;
  }

  // --- Snapshot -------------------------------------------------------------------------------

  private publish(): void {
    this.reportAbsence();
    this.searchStart();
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
    for (const listener of this.listeners)
      try {
        listener(next);
      } catch (error) {
        // A mistake in the page must show up there, and must not stop the match.
        queueMicrotask(() => {
          throw error;
        });
      }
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
      knocks: client?.knocks ?? [],
      code: client?.code ?? null,
      knockUntil: client?.knockUntil ?? null,
      locked: view?.locked ?? false,
      gameId: this.table?.game ?? this.match?.game ?? null,
      settings: this.table?.terms.settings ?? null,
      seats: (view?.seats ?? []).map(({ seat, name, online, connection }) => ({
        id: 'seat-' + seat,
        seat,
        name,
        role: seat === view!.owner ? 'host' : 'guest',
        ready:
          seat === view!.owner ||
          (seat === view!.you ? this.accepted !== null : this.ready.has(seat)),
        connected:
          seat === view!.you ||
          (others.includes(seat) ? this.isLinked(seat) : online),
        joining:
          seat !== view!.you &&
          !this.arrived.has(seat) &&
          (connection === 0 ||
            (online && others.includes(seat) && !this.isLinked(seat))),
        isLocal: seat === view!.you,
      })),
      waitingForSeat: absent,
      starting: this.starting && !this.match,
      visiting:
        !this.match &&
        !!view?.match.start &&
        view.match.epoch?.members.includes(view.you) === false,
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
      missing !== state.seat &&
      (information === 'open' || missing !== match.hub) &&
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
      // Not the phase: a page that was away can end the match alone before it hears of its removal.
      watching: state.seat !== null && !members.includes(state.seat),
      problem: match.problem,
      deadline: match.deadline,
      stalled: match.stalled,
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
  try {
    // START needs this form. Without its limit on depth the snapshot could not be compared.
    canonical(value);
  } catch {
    return false;
  }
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
