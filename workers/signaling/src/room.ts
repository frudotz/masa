import { bytesToHex } from '@masa/game-engine';
import {
  asVerifiedStart,
  authenticate,
  bodyHash,
  consentsHash,
  encodeRelay,
  encodeWire,
  parseRelay,
  RELAY_BROADCAST,
  RELAY_FRAME_LIMIT,
  RELAY_IDLE,
  signBody,
  webCryptoP256,
} from '@masa/protocol';
import type {
  Body,
  Message,
  Signed,
  VerifiedStart,
  WireMessage,
} from '@masa/protocol';
import { DurableObject } from 'cloudflare:workers';
import type { Budget } from './budget';
import { budgetOf } from './env';
import type { Env } from './env';
import { BLOCK, dayOf, denied, LEASE_FRAMES } from './ledger';
import type { Denied, Reservation } from './ledger';
import {
  CLOSE,
  FLOOD_ENTRIES,
  KNOCK_MS,
  INVITE_ENTRIES,
  KNOCK_TICKETS,
  LATE_MESSAGES,
  OPEN_KNOCKS,
  REQUEST_POINTS,
  ROOM_BLOCKS,
  ROOM_LEASES,
  ROOM_LIFE_MS,
  ROTATES,
  SEAT_RATE,
  SEAT_SHARE,
  STRIKES,
  TEXT_BYTES,
  WRITE_POINTS,
  WRITES,
} from './limits';
import {
  allAsked,
  canConsent,
  canRemove,
  canReport,
  canReturn,
  loseForGood,
  newMatch,
  nextGrant,
  openEpoch,
  overdue,
  owesConsent,
  roles,
  running,
} from './match';
import { parseCommand, PROTOCOL } from './messages';
import type { Command, ErrorCode, Guest } from './messages';
import {
  byteLength,
  randomBase32,
  randomSecret,
  same,
  sha256,
} from './secrets';
import {
  countEntry,
  countResume,
  expiry,
  freeSeat,
  heirOf,
  holdsTicket,
  matchResume,
  newSeat,
  newTicket,
} from './state';
import type { RoomState, Seat } from './state';
import { newSeatCount, newTraffic, newWindow, rollOver, tick } from './traffic';
import type { Ask, Attachment, Failure, Link, Traffic } from './traffic';

export type Refused = { readonly ok: false; readonly reason: 'refused' };
export type TooOften = { readonly ok: false; readonly reason: 'rate' };
export type Entered = {
  readonly ok: true;
  readonly room: string;
  readonly ticket: string;
};
export type Seated = Entered & { readonly seat: number };
export type Created = Seated & {
  readonly secret: string;
  readonly code: string | null;
  readonly scarce: boolean;
};
export type Knocked = Entered & { readonly until: number };

const refused: Refused = { ok: false, reason: 'refused' };
const tooOften: TooOften = { ok: false, reason: 'rate' };
const UNKNOWN_MS = 60_000;
// Each empty period can schedule cleanup, then move it to the room deadline if
// somebody returns. Reserve both in the existing write, before hibernation.
const CLEANUP_ROWS = 2;
/** The others also happen to correct clients, for example when a seat just went offline. */
const FAULTS: ReadonlySet<ErrorCode> = new Set(['format', 'refused']);
const p256 = { name: 'ECDSA', namedCurve: 'P-256' };
const text = new TextEncoder();
/** A socket may already be broken. Its close event follows, and the others must not suffer. */
function quietly(action: () => void): void {
  try {
    action();
  } catch {
    // Nothing to do.
  }
}
const close = (socket: WebSocket, code: number, reason: string): void =>
  quietly(() => socket.close(code, reason));
const onCurve = (key: string): Promise<boolean> =>
  crypto.subtle
    .importKey(
      'raw',
      Uint8Array.from(key.match(/../g)!, (hex) => parseInt(hex, 16)),
      p256,
      false,
      ['verify'],
    )
    .then(
      () => true,
      () => false,
    );
const wireOf = (message: WireMessage): string =>
  new TextDecoder().decode(encodeWire(message));
/** GRANT and BASE certificate of one change of members, kept until the room expires. */
type Proof = { readonly match: string; readonly wires: readonly string[] };

export class Room extends DurableObject<Env> {
  /** Always equal to the stored row. Change it only through `update`. */
  private state: RoomState | null = null;
  private readonly links = new Map<number, Link>();
  private readonly knocks = new Map<string, WebSocket>();
  private traffic: Traffic;
  private signer: Promise<CryptoKey> | null = null;
  private start: VerifiedStart | null = null;
  private rosterTurn = 0;
  private restarting = false;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.traffic = newTraffic(this.now());
    const { sql } = ctx.storage;
    // Reading first: a request for an unknown room must not write anything.
    if (
      sql.exec("SELECT 1 FROM sqlite_master WHERE name = 'room'").toArray()
        .length === 0
    )
      return;
    const [row] = sql.exec('SELECT body FROM room WHERE id = 1').toArray();
    if (!row) return;
    const state = JSON.parse(String(row['body'])) as RoomState;
    this.state = state;
    this.traffic = state.traffic ?? this.traffic;
    for (const socket of ctx.getWebSockets()) {
      const saved = socket.deserializeAttachment() as Attachment | null;
      if (!saved || 'gone' in saved || socket.readyState !== WebSocket.OPEN)
        continue;
      if ('knock' in saved) {
        this.knocks.set(saved.knock, socket);
      } else if (this.seat(saved.seat)?.connection === saved.connection) {
        const { traffic, late, ...link } = saved;
        void late;
        this.links.set(saved.seat, { ...link, socket });
        this.traffic = traffic;
      }
    }
  }

  protected now(): number {
    return Date.now();
  }

  // --- State -------------------------------------------------------------------------------

  /**
   * One row per call, and one more for a proof. If a write fails, nothing is stored and memory
   * still equals storage.
   */
  private update<T>(
    change: (draft: RoomState) => T,
    proof: Proof | null = null,
  ): T {
    if (!this.state) throw new Error('No room');
    const draft = structuredClone(this.state);
    const result = change(draft);
    draft.allowance.rows += proof ? 2 : 1;
    const { storage } = this.ctx;
    storage.transactionSync(() => {
      storage.sql.exec(
        'INSERT INTO room VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET body = excluded.body',
        JSON.stringify(draft),
      );
      if (proof)
        storage.sql.exec(
          'INSERT INTO room (body) VALUES (?)',
          JSON.stringify(proof),
        );
    });
    this.state = draft;
    return result;
  }

  private live(): RoomState | null {
    return this.state && this.now() < expiry(this.state) ? this.state : null;
  }

  private seat(seat: number): Seat | undefined {
    return this.state?.seats.find((item) => item.seat === seat);
  }

  private async wakeBy(time: number): Promise<void> {
    const current = await this.ctx.storage.getAlarm();
    if (!this.state || (current !== null && current <= time)) return;
    await this.ctx.storage.setAlarm(time);
  }

  /** The only timer: it removes an empty or old room. */
  override async alarm(): Promise<void> {
    if (!this.state) return;
    if (this.state.emptySince === null && this.links.size === 0) this.rest();
    const due = expiry(this.state);
    if (this.now() < due) return this.wakeBy(due);
    await this.destroy(CLOSE.expired, 'expired');
  }

  private async destroy(code: number, reason: string): Promise<void> {
    const { state } = this;
    this.state = null;
    this.links.clear();
    this.knocks.clear();
    for (const socket of this.ctx.getWebSockets()) close(socket, code, reason);
    try {
      await this.ctx.storage.deleteAll();
    } catch (error) {
      // The alarm is still set and tries again.
      this.state = state;
      throw error;
    }
    await this.ctx.storage.deleteAlarm();
  }

  // --- Budget ------------------------------------------------------------------------------

  /** No answer, no budget. */
  private async reserve(
    ask: (
      budget: DurableObjectStub<Budget>,
    ) => Promise<Reservation> | Reservation,
  ): Promise<Reservation> {
    try {
      return await ask(budgetOf(this.env));
    } catch {
      return denied('unknown', this.now());
    }
  }

  private affordable(): boolean {
    const { state, traffic } = this;
    rollOver(traffic, this.now());
    if (!state || state.allowance.day !== traffic.day) return false;
    const { blocks, requests, rows } = state.allowance;
    return (
      requests < blocks * BLOCK.requests &&
      rows < blocks * BLOCK.rows &&
      traffic.messages <= blocks * BLOCK.messages
    );
  }

  /**
   * A room that used up its block, or lives into a new UTC day, reserves another one. Everything
   * else waits meanwhile, so one block is reserved for all, and messages keep their order.
   */
  private async afford(): Promise<Denied | null> {
    if (this.affordable()) return null;
    return this.ctx.blockConcurrencyWhile(() =>
      // An error in here would restart the object.
      this.extend().catch(() => denied('unknown', this.now())),
    );
  }

  private async extend(): Promise<Denied | null> {
    if (!this.state) return denied('unknown', this.now());
    if (this.affordable()) return null;
    if (this.state.allowance.total >= ROOM_BLOCKS) return this.usedUp('room');
    const closed = this.closedLane('room');
    if (closed) return closed;
    const { network } = this.state;
    const answer = await this.reserve((budget) =>
      budget.reserve('extend', network),
    );
    if (!answer.ok) {
      this.closeLane('room', answer);
      return answer;
    }
    if (!this.state) return denied('unknown', this.now());
    this.update((draft) => {
      draft.scarce = answer.scarce;
      const { allowance } = draft;
      const day = dayOf(this.now());
      if (allowance.day !== day)
        Object.assign(allowance, { day, blocks: 0, requests: 0, rows: 0 });
      allowance.blocks++;
      allowance.total++;
      allowance.rows++; // the ledger
    });
    return null;
  }

  private usedUp(reason: 'room' | 'seat'): Denied {
    return { ok: false, reason, resetAt: expiry(this.state!) };
  }

  private counts(seat: number) {
    return (this.traffic.seats[seat] ??= newSeatCount(this.now()));
  }

  /** So that one guest cannot use up the room for the others. The room is the owner's anyway. */
  private overShare(seat: number): Denied | null {
    return this.used(seat) > SEAT_SHARE ? this.usedUp('seat') : null;
  }

  /** An owner pays nothing, so a seat that hands the room on starts its share at that moment. */
  private used(seat: number): number {
    const known = this.seat(seat);
    if (!known || seat === this.state!.owner) return 0;
    return this.counts(seat).used + known.entries * REQUEST_POINTS;
  }

  private spend(seat: number, points: number): void {
    if (seat !== this.state!.owner) this.counts(seat).used += points;
  }

  /** For commands a seat can repeat as often as it likes. False if it did that too often. */
  private mayWrite(link: Link): boolean {
    const counts = this.counts(link.seat);
    const within = tick(counts.writes, this.now(), WRITES);
    if (within) this.spend(link.seat, WRITE_POINTS);
    this.checkpoint();
    if (!within) this.fail(link, 'rate');
    return within;
  }

  /** Remembers a refusal until the reset, or for a minute if the budget did not answer. */
  private closeLane(lane: 'room' | 'relay', answer: Denied): void {
    const until =
      answer.reason === 'unknown' ? this.now() + UNKNOWN_MS : answer.resetAt;
    this.traffic.closed[lane] = { until, answer };
    this.checkpoint();
  }

  private closedLane(lane: 'room' | 'relay'): Denied | null {
    const closed = this.traffic.closed[lane];
    return closed && this.now() < closed.until ? closed.answer : null;
  }

  // --- HTTP entry points, called by the Worker -------------------------------------------------

  async create(
    room: string,
    { name, resume }: Guest,
    network: number,
  ): Promise<Created | Refused | Denied> {
    if (this.state) return refused;
    const secret = randomSecret();
    const code = randomBase32(8);
    const ticket = randomSecret();
    const [invite, codeHash, ticketHash] = await Promise.all(
      [secret, code, ticket].map(sha256),
    );
    const keys = (await crypto.subtle.generateKey(p256, true, [
      'sign',
      'verify',
    ])) as CryptoKeyPair;
    const signingKey = (await crypto.subtle.exportKey(
      'jwk',
      keys.privateKey,
    )) as JsonWebKey;
    const publicKey = (await crypto.subtle.exportKey(
      'raw',
      keys.publicKey,
    )) as ArrayBuffer;
    const now = this.now();
    const answer = await this.reserve((budget) =>
      budget.reserve('room', network, {
        code: codeHash!,
        room,
        until: now + ROOM_LIFE_MS,
      }),
    );
    if (!answer.ok) return answer;
    if (this.state) return refused;
    const owner = newSeat(0, name, resume, now);
    owner.entries = 0;
    owner.ticket = newTicket(ticketHash!, now);
    this.ctx.storage.sql.exec(
      'CREATE TABLE IF NOT EXISTS room (id INTEGER PRIMARY KEY, body TEXT NOT NULL)',
    );
    this.state = {
      id: room,
      created: now,
      network,
      emptySince: now,
      signingKey,
      publicKey: bytesToHex(new Uint8Array(publicKey)),
      invite: invite!,
      invites: 1,
      entries: 0,
      rotates: newWindow(now),
      codes: answer.code,
      code: answer.code ? codeHash! : null,
      locked: false,
      owner: 0,
      sessions: 0,
      seats: [owner],
      knocks: [],
      match: newMatch(randomBase32(16)),
      scarce: answer.scarce,
      leases: { used: 0, match: null },
      traffic: null,
      // Ledger row, code row with its later removal, and two rows for creating this table.
      allowance: {
        day: dayOf(now),
        blocks: 1,
        requests: 1,
        rows: 5 + CLEANUP_ROWS,
        total: 1,
      },
    };
    try {
      this.update(() => undefined);
    } catch (error) {
      this.state = null;
      throw error;
    }
    await this.wakeBy(expiry(this.state));
    return {
      ok: true,
      room,
      seat: 0,
      ticket,
      secret,
      code: answer.code ? code : null,
      scarce: answer.scarce,
    };
  }

  /** Joins with the invite secret. The same proof again returns the same seat. */
  async join(
    secret: string,
    { name, resume }: Guest,
  ): Promise<Seated | Refused | TooOften | Denied> {
    const ticket = randomSecret();
    const [proof, hash] = await Promise.all([sha256(secret), sha256(ticket)]);
    const target = (): number | null => {
      const state = this.live();
      if (!state || !same(state.invite, proof)) return null;
      const known = state.seats.find((seat) => same(seat.resume, resume));
      if (known) return known.seat;
      return state.locked || state.entries >= INVITE_ENTRIES
        ? null
        : freeSeat(state);
    };
    const early = target();
    if (early === null) return refused;
    if (this.tooOften(early)) return tooOften;
    const closed = this.overShare(early) ?? (await this.afford());
    if (closed) return closed;
    // From here to the end nothing can run in between.
    const seat = target();
    if (seat === null) return refused;
    if (this.tooOften(seat)) return tooOften;
    const now = this.now();
    return this.update((draft) => {
      let entry = draft.seats.find((item) => item.seat === seat);
      if (entry) {
        countResume(entry, now);
        countEntry(draft, entry);
      } else {
        draft.entries++;
        entry = newSeat(seat, name, resume, now);
        draft.seats.push(entry);
      }
      entry.ticket = newTicket(hash, now);
      draft.allowance.requests++;
      return { ok: true, room: draft.id, seat, ticket };
    });
  }

  /** The short code gives only the right to ask the owner. */
  async knock(
    code: string,
    { name, resume }: Guest,
  ): Promise<Knocked | Refused | Denied> {
    const ticket = randomSecret();
    const [proof, hash] = await Promise.all([sha256(code), sha256(ticket)]);
    const allowed = (): boolean => {
      const state = this.live();
      if (!state || state.locked || !same(state.code, proof)) return false;
      if (state.entries >= INVITE_ENTRIES) return false;
      const open = state.knocks.filter(({ until }) => this.now() < until);
      const known = open.find((item) => same(item.resume, resume));
      return known
        ? known.tickets < KNOCK_TICKETS
        : open.length < OPEN_KNOCKS && freeSeat(state) !== null;
    };
    if (!allowed()) return refused;
    const closed = await this.afford();
    if (closed) return closed;
    if (!allowed()) return refused;
    const now = this.now();
    return this.update((draft) => {
      draft.knocks = draft.knocks.filter(({ until }) => now < until);
      let entry = draft.knocks.find((item) => same(item.resume, resume));
      if (!entry) {
        const id = randomSecret();
        const until = now + KNOCK_MS;
        entry = { id, name, resume, until, ticket: null, tickets: 0 };
        draft.knocks.push(entry);
      }
      entry.ticket = newTicket(hash, now);
      entry.tickets++;
      draft.entries++;
      draft.allowance.requests += 2; // and the lookup of the code
      return { ok: true, room: draft.id, ticket, until: entry.until };
    });
  }

  async resume(
    current: string,
    next: string,
  ): Promise<Seated | Refused | TooOften | Denied> {
    const ticket = randomSecret();
    const [proof, hash] = await Promise.all([sha256(current), sha256(ticket)]);
    const find = () => {
      const state = this.live();
      return state && matchResume(state, proof, next);
    };
    const early = find();
    if (!early) return refused;
    if (this.tooOften(early.seat)) return tooOften;
    const closed = this.overShare(early.seat) ?? (await this.afford());
    if (closed) return closed;
    const found = find();
    if (!found) return refused;
    if (this.tooOften(found.seat)) return tooOften;
    const now = this.now();
    return this.update((draft) => {
      const seat = draft.seats.find((item) => item.seat === found.seat)!;
      countResume(seat, now);
      countEntry(draft, seat);
      if (found.step === 'rotate') {
        seat.previous = seat.resume;
        seat.resume = next;
      }
      // One ticket per seat: the earlier one stops working here.
      seat.ticket = newTicket(hash, now);
      draft.allowance.requests++;
      return { ok: true, room: draft.id, seat: seat.seat, ticket };
    });
  }

  private tooOften(seat: number): boolean {
    const known = this.seat(seat);
    return !!known && !countResume(structuredClone(known), this.now());
  }

  /** WebSocket upgrade. The Worker has checked the Origin and the shape of the ticket. */
  override async fetch(request: Request): Promise<Response> {
    const ticket = request.headers.get('Sec-WebSocket-Protocol')?.slice(-22);
    const hash = await sha256(ticket ?? '');
    const now = this.now();
    const state = this.live();
    const seat = state?.seats.find((item) => holdsTicket(item, hash, now));
    const knock = state?.knocks.find(
      (item) => now < item.until && holdsTicket(item, hash, now),
    );
    if (!seat && !knock) return new Response(null, { status: 403 });
    const { 0: client, 1: server } = new WebSocketPair();
    if (seat) {
      const connection = this.update((draft) => {
        const entry = draft.seats.find((item) => item.seat === seat.seat)!;
        entry.ticket = null;
        countEntry(draft, entry);
        draft.emptySince = null;
        draft.traffic = null;
        draft.allowance.requests++;
        return ++entry.connection;
      });
      this.ctx.acceptWebSocket(server);
      const old = this.links.get(seat.seat);
      this.attach(server, seat.seat, connection);
      if (old) close(old.socket, CLOSE.replaced, 'replaced');
      this.publish();
      this.catchUp(this.links.get(seat.seat)!, null);
      void this.publishRoster();
      // A seat that comes back during a change of members needs the GRANT.
      this.ctx.waitUntil(this.settleGrant());
    } else if (knock) {
      this.update((draft) => {
        draft.knocks.find(({ id }) => id === knock.id)!.ticket = null;
        draft.allowance.requests++;
      });
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ knock: knock.id } satisfies Attachment);
      const old = this.knocks.get(knock.id);
      if (old) close(old, CLOSE.replaced, 'replaced');
      this.knocks.set(knock.id, server);
      quietly(() =>
        server.send(JSON.stringify({ type: 'knock', until: knock.until })),
      );
      this.publish();
    }
    return new Response(null, {
      status: 101,
      webSocket: client,
      headers: { 'Sec-WebSocket-Protocol': PROTOCOL },
    });
  }

  private attach(socket: WebSocket, seat: number, connection: number): void {
    this.links.set(seat, {
      socket,
      seat,
      connection,
      keys: null,
      told: 0,
      asks: null,
    });
    this.checkpoint();
  }

  // --- Outgoing ----------------------------------------------------------------------------------

  /** Copies the counters to every socket. This costs no row and survives hibernation. */
  private checkpoint(): void {
    for (const { socket, ...link } of this.links.values())
      quietly(() =>
        socket.serializeAttachment({
          ...link,
          traffic: this.traffic,
        } satisfies Attachment),
      );
  }

  private send(link: Link, data: object | string | Uint8Array): void {
    if (link.socket.readyState !== WebSocket.OPEN) return;
    const frame =
      typeof data === 'string' || data instanceof Uint8Array
        ? data
        : JSON.stringify(data);
    quietly(() => {
      link.socket.send(frame);
    });
  }

  private fail(link: Link, code: ErrorCode): void {
    this.send(link, { type: 'error', code } satisfies Failure);
    if (FAULTS.has(code)) this.strike(link);
  }

  /** Whoever goes on like this is cut off, also after a new connection. */
  private strike(link: Link): void {
    if (this.links.get(link.seat) !== link) return;
    const within = tick(this.counts(link.seat).strikes, this.now(), STRIKES);
    this.checkpoint();
    if (!within) this.ctx.waitUntil(this.hangUp(link, CLOSE.rate, 'rate'));
  }

  private quota(link: Link, lane: 'room' | 'relay', answer: Denied): void {
    const { reason, resetAt } = answer;
    this.send(link, {
      type: 'error',
      code: 'quota',
      lane,
      reason,
      resetAt,
    } satisfies Failure);
  }

  /** The budget does not cover what a seat still sends after it was told to stop. */
  private overQuota(link: Link, lane: 'room' | 'relay', answer: Denied): void {
    this.quota(link, lane, answer);
    this.strike(link);
  }

  private sendWire(message: WireMessage): void {
    const wire = wireOf(message);
    for (const link of this.links.values()) this.send(link, wire);
  }

  /** The seat every other seat connects to: the authority of a match, else the owner. */
  private hub(): number {
    return roles(this.state!.match)?.authority ?? this.state!.owner;
  }

  /** Sends the whole public state. Outgoing messages are free, and nobody can miss a step. */
  private publish(): void {
    if (!this.state) return;
    const view = this.view();
    for (const link of this.links.values()) this.show(link, view);
  }

  private show(link: Link, { knocks, ...view } = this.view()): void {
    this.send(link, {
      ...view,
      you: link.seat,
      ...(link.seat === view.owner ? { knocks } : {}),
    });
  }

  private view() {
    const state = this.state!;
    const { match } = state;
    const epoch = roles(match);
    const now = this.now();
    return {
      type: 'room',
      now,
      room: state.id,
      roomKey: state.publicKey,
      owner: state.owner,
      hub: this.hub(),
      locked: state.locked,
      relay: this.env.RELAY !== 'on' ? 'off' : state.scarce ? 'scarce' : 'on',
      seats: state.seats.map(({ seat, name, connection }) => ({
        seat,
        name,
        connection,
        online: this.links.has(seat),
      })),
      match: {
        id: match.id,
        start: match.start?.hash ?? null,
        epoch: epoch && {
          number: epoch.number,
          members: epoch.members,
          authority: epoch.authority,
          open: match.grant === null,
        },
        away: match.away.map((away) => ({ ...away, asked: this.asked(away) })),
        removal: match.removal && {
          seat: match.removal.seat,
          since: match.removal.since,
        },
        ended: match.ended,
      },
      /** For the owner only. */
      knocks: state.knocks
        .filter(({ id, until }) => now < until && this.knocks.has(id))
        .map(({ id, name, until }) => ({ id, name, until })),
    };
  }

  /** Seats that want to go on without this absent one. */
  private asked({ seat, since }: Ask): number[] {
    return [...this.links.values()]
      .filter(({ asks }) => asks?.seat === seat && asks.since === since)
      .map((link) => link.seat)
      .sort();
  }

  /** Lets a seat that missed changes of members prove them, even one that was removed. */
  private catchUp(link: Link, earlier: string | null): void {
    const { match } = this.state!;
    if (!earlier && (match.epoch?.number ?? 1) === 1) return;
    const rows = this.ctx.storage.sql
      .exec('SELECT body FROM room WHERE id > 1 ORDER BY id')
      .toArray();
    for (const row of rows) {
      const proof = JSON.parse(String(row['body'])) as Proof;
      if (proof.match === (earlier ?? match.id))
        for (const wire of proof.wires) this.send(link, wire);
    }
  }

  private sign<B extends Body>(body: B): Promise<Signed<B>> {
    this.signer ??= crypto.subtle.importKey(
      'jwk',
      this.state!.signingKey,
      p256,
      false,
      ['sign'],
    );
    return this.signer.then((key) =>
      signBody(webCryptoP256(crypto.subtle, key), body),
    );
  }

  private async publishRoster(): Promise<void> {
    const { state } = this;
    const turn = ++this.rosterTurn;
    if (!state) return;
    const members = state.seats
      .flatMap(({ seat, session, signingKey, connection }) =>
        signingKey === null
          ? []
          : [
              {
                seat,
                sessionGeneration: session,
                signingKey,
                connectionGeneration: connection,
                relayKey: this.links.get(seat)?.keys?.relay ?? null,
              },
            ],
      )
      .sort((left, right) => left.seat - right.seat);
    if (members.length < 2) return;
    const roster = await this.sign({ kind: 'ROSTER', room: state.id, members });
    if (turn === this.rosterTurn) this.sendWire(roster);
  }

  // --- Incoming ----------------------------------------------------------------------------------

  override async webSocketMessage(
    socket: WebSocket,
    data: string | ArrayBuffer,
  ): Promise<void> {
    const link = [...this.links.values()].find(
      (item) => item.socket === socket,
    );
    // An old socket, or a knock: neither may say anything.
    if (!link || !this.live()) return this.ignore(socket);
    const now = this.now();
    rollOver(this.traffic, now);
    const withinRate = tick(this.counts(link.seat).messages, now, SEAT_RATE);
    const frame = typeof data !== 'string';
    if (!frame) this.countMessage(link);
    this.checkpoint();
    if (!withinRate) return this.hangUp(link, CLOSE.rate, 'rate');
    if (
      frame
        ? data.byteLength > RELAY_FRAME_LIMIT
        : data.length > TEXT_BYTES || byteLength(data) > TEXT_BYTES
    )
      return this.hangUp(link, CLOSE.tooBig, 'size');
    try {
      await (frame
        ? this.relay(link, new Uint8Array(data))
        : this.text(link, data));
    } catch {
      // For example a write the platform refused. Nothing changed, so the sender may try again.
      this.fail(link, 'unavailable');
    }
  }

  private ignore(socket: WebSocket): Promise<void> | void {
    close(socket, CLOSE.removed, 'removed');
    const saved = (socket.deserializeAttachment() as Attachment | null) ?? {
      gone: true,
    };
    const late = (saved.late ?? 0) + 1;
    quietly(() =>
      socket.serializeAttachment({ ...saved, late } satisfies Attachment),
    );
    if (late > LATE_MESSAGES) return this.cutOff(saved);
  }

  /**
   * A client that never answers the close can send for ever, and every message costs quota. Only a
   * restart of the object ends such a connection. The others lose theirs too and resume, so the
   * sender loses its seat, and its invite pays.
   */
  private async cutOff(from: Attachment): Promise<void> {
    // More of its messages arrive before the restart.
    if (this.restarting) return;
    this.restarting = true;
    try {
      if (this.state) await this.punish(from);
      await this.ctx.storage.sync();
    } finally {
      // Also if nothing can be written any more.
      this.ctx.abort('A closed socket went on sending');
    }
  }

  private async punish(from: Attachment): Promise<void> {
    const seat = 'seat' in from ? from.seat : null;
    this.update((draft) => {
      if (!('gone' in from)) draft.entries += FLOOD_ENTRIES;
      if (seat !== null) this.giveUp(draft, seat);
    });
    if (seat !== null) delete this.traffic.seats[seat];
    if (this.state!.seats.length === 0)
      return this.destroy(CLOSE.expired, 'expired');
    // Nobody is connected after the restart.
    if (this.state!.emptySince === null) this.rest();
    await this.wakeBy(expiry(this.state!));
  }

  private countMessage(link: Link): void {
    this.traffic.messages++;
    this.spend(link.seat, 1);
  }

  private async text(link: Link, data: string): Promise<void> {
    const evidence = data.startsWith('{"payload":');
    const command = evidence ? null : parseCommand(data);
    // Ending something must work without any budget. Each needs a seat, and seats are paid for.
    const ending =
      command?.type === 'leave' ||
      (command?.type === 'kick' && link.seat === this.state!.owner);
    if (!ending) {
      const closed = this.overShare(link.seat) ?? (await this.afford());
      if (closed) return this.overQuota(link, 'room', closed);
    }
    if (evidence) {
      await this.evidence(link, data);
      return this.remind(link);
    }
    if (!command) return this.fail(link, 'format');
    return this.command(link, command);
  }

  private async command(link: Link, command: Command): Promise<void> {
    const state = this.state!;
    const { seat } = link;
    switch (command.type) {
      case 'register':
        return this.register(link, command.signingKey, command.relayKey);
      case 'description':
      case 'candidates': {
        // Star topology: two guests never learn each other's addresses. No answer, because it may
        // still be meant for the hub of a moment ago.
        const hub = this.hub();
        const { to, ...content } = command;
        if (to === seat) return this.fail(link, 'refused');
        if (to !== hub && seat !== hub) return;
        const target = this.links.get(to);
        if (!target) return this.fail(link, 'offline');
        return this.send(target, {
          ...content,
          from: seat,
          connection: link.connection,
        });
      }
      case 'missing':
      case 'return':
      case 'remove':
        this.absence(link, command);
        return this.remind(link);
      case 'state':
        this.endIfLate();
        this.show(link);
        this.catchUp(link, command.match);
        return this.settleGrant();
      case 'leave':
        return this.dismiss(seat, CLOSE.left, 'left');
    }
    if (seat !== state.owner) return this.fail(link, 'refused');
    switch (command.type) {
      case 'admit':
        return this.admit(link, command.knock, command.accept);
      case 'kick':
        if (command.seat === seat || !this.seat(command.seat))
          return this.fail(link, 'refused');
        return this.kick(command.seat);
      case 'rotate':
        return this.rotate(link);
      case 'lock':
        if (command.locked === state.locked) return this.show(link);
        if (!this.mayWrite(link)) return;
        this.update((draft) => (draft.locked = command.locked));
        return this.publish();
      case 'next':
        // Nothing to clear: the match id is still unused.
        if (!state.match.start) return this.show(link);
        if (!this.mayWrite(link)) return;
        return this.nextMatch(link);
    }
  }

  private async register(
    link: Link,
    signingKey: string,
    relayKey: string | null,
  ): Promise<void> {
    // Holds later messages back: a `return` sent right behind this one finds the seat ready.
    const usable = await this.ctx.blockConcurrencyWhile(() =>
      Promise.all([signingKey, relayKey ?? signingKey].map(onCurve)),
    );
    const seat = this.current(link);
    if (!seat || !this.state) return;
    if (usable.includes(false)) return this.fail(link, 'format');
    if (seat.signingKey !== signingKey) {
      const { match, seats } = this.state;
      if (running(match) && match.start?.players.includes(link.seat))
        return this.fail(link, 'key-locked');
      if (seats.some((item) => item.signingKey === signingKey))
        return this.fail(link, 'refused');
      if (!this.mayWrite(link)) return;
      this.update((draft) => {
        const entry = draft.seats.find((item) => item.seat === link.seat)!;
        entry.signingKey = signingKey;
        entry.session = ++draft.sessions;
      });
    }
    link.keys = { relay: relayKey };
    this.checkpoint();
    await this.publishRoster();
  }

  /** The seat, if this is still its valid connection. Ask again after every await. */
  private current(link: Link): Seat | undefined {
    return this.links.get(link.seat) === link
      ? this.seat(link.seat)
      : undefined;
  }

  private admit(owner: Link, id: string, accept: boolean): void {
    const now = this.now();
    const state = this.state!;
    const socket = this.knocks.get(id);
    const knock = state.knocks.find((item) => item.id === id);
    const seat = freeSeat(state);
    if (!socket || !knock || now >= knock.until)
      return this.fail(owner, 'refused');
    if (accept && (state.locked || seat === null))
      return this.fail(owner, 'refused');
    if (!this.mayWrite(owner)) return;
    this.update((draft) => {
      draft.knocks = draft.knocks.filter((item) => item.id !== id);
      if (!accept) return;
      const entry = newSeat(seat!, knock.name, knock.resume, now);
      entry.connection = 1;
      draft.seats.push(entry);
    });
    this.knocks.delete(id);
    // The knocking socket becomes the seat's socket: no polling and no second upgrade.
    if (accept) this.attach(socket, seat!, 1);
    else this.turnAway(socket);
    this.publish();
  }

  /** Says it as a message too: a close can reach a client late that never sent anything. */
  private turnAway(socket: WebSocket): void {
    quietly(() =>
      socket.send(
        JSON.stringify({ type: 'error', code: 'refused' } satisfies Failure),
      ),
    );
    close(socket, CLOSE.removed, 'removed');
  }

  private async kick(seat: number): Promise<void> {
    const old = this.state!.code;
    await this.dismiss(seat, CLOSE.removed, 'removed', true);
    return this.newInvite(old);
  }

  private async rotate(link: Link): Promise<void> {
    const { code, rotates } = this.state!;
    if (!tick({ ...rotates }, this.now(), ROTATES))
      return this.fail(link, 'rate');
    this.update((draft) => {
      tick(draft.rotates, this.now(), ROTATES);
      this.revoke(draft);
    });
    this.dropKnocks();
    return this.newInvite(code);
  }

  private revoke(draft: RoomState): void {
    draft.invite = null;
    draft.invites++;
    draft.entries = 0;
    draft.code = null;
    draft.knocks = [];
    if (!draft.codes) return;
    // `newInvite` replaces the code in the Budget object: one call, two rows.
    draft.allowance.requests++;
    draft.allowance.rows += 2;
  }

  private dropKnocks(): void {
    for (const socket of this.knocks.values()) this.turnAway(socket);
    this.knocks.clear();
  }

  private giveUp(draft: RoomState, seat: number): void {
    // Its invite pays, so that leaving and joining again is no way to a new share.
    draft.entries += Math.floor(
      (this.used(seat) * INVITE_ENTRIES) / SEAT_SHARE,
    );
    draft.seats = draft.seats.filter((item) => item.seat !== seat);
    if (draft.owner === seat)
      draft.owner = heirOf(draft, (item) => this.links.has(item));
    loseForGood(draft.match, seat, this.now());
  }

  /**
   * A seat leaves for good. One write ends its credentials and, after a kick, also the link, the
   * code and the open knocks. Only then anybody hears of it.
   */
  private async dismiss(
    seat: number,
    code: number,
    reason: string,
    kicked = false,
  ): Promise<void> {
    const link = this.links.get(seat);
    this.update((draft) => {
      this.giveUp(draft, seat);
      if (kicked) this.revoke(draft);
    });
    if (kicked) this.dropKnocks();
    // Its sockets no longer speak for the seat, which somebody else may get.
    for (const socket of this.ctx.getWebSockets()) {
      const saved = socket.deserializeAttachment() as Attachment | null;
      if (saved && 'seat' in saved && saved.seat === seat)
        quietly(() =>
          socket.serializeAttachment({
            gone: true,
            late: saved.late ?? 0,
          } satisfies Attachment),
        );
    }
    this.links.delete(seat);
    // The next player on this seat starts fresh.
    delete this.traffic.seats[seat];
    this.checkpoint();
    if (link) close(link.socket, code, reason);
    if (this.state!.seats.length === 0)
      return this.destroy(CLOSE.expired, 'expired');
    this.publish();
    await this.publishRoster();
    if (this.links.size === 0) await this.emptied();
  }

  /** The old link and code are already dead. A failure here leaves the room without an invite. */
  private async newInvite(old: string | null): Promise<void> {
    if (!this.state) return;
    const { codes, id, created, invites } = this.state;
    const secret = randomSecret();
    const code = randomBase32(8);
    const [invite, codeHash] = await Promise.all([
      sha256(secret),
      sha256(code),
    ]);
    let registered = false;
    if (codes) {
      try {
        const until = created + ROOM_LIFE_MS;
        registered = await budgetOf(this.env).replaceCode(old, {
          code: codeHash,
          room: id,
          until,
        });
      } catch {
        // The room stays reachable by link.
      }
    }
    if (this.state?.invites !== invites) return;
    this.update((draft) => {
      draft.invite = invite;
      draft.code = registered ? codeHash : null;
    });
    const owner = this.links.get(this.state.owner);
    if (owner)
      this.send(owner, {
        type: 'invite',
        secret,
        code: registered ? code : null,
      });
    this.publish();
  }

  // --- Match evidence ------------------------------------------------------------------------------

  /** A GRANT without its BASE certificate is not stored as proof yet, so it is kept here. */
  private async nextMatch(link: Link): Promise<void> {
    const { id } = this.state!.match;
    const pending = await this.pendingGrant();
    if (!this.current(link)) return;
    const { match, owner } = this.state!;
    if (
      owner !== link.seat ||
      match.id !== id ||
      match.grant?.epoch !== pending?.grant.body.epoch
    )
      return this.fail(link, 'unavailable');
    this.update(
      (draft) => (draft.match = newMatch(randomBase32(16))),
      pending && { match: id, wires: [wireOf(pending)] },
    );
    this.start = null;
    this.publish();
  }

  /**
   * A seat that was still busy with the previous change may have ignored the window. Whatever it
   * sends about the match, it is told again until it has consented. No timer is needed.
   */
  private remind(link: Link): void {
    if (!this.current(link) || !this.live()) return;
    this.endIfLate();
    if (owesConsent(this.state!.match, link.seat)) this.show(link);
  }

  /** Ends the match if one of its deadlines has passed. */
  private endIfLate(): void {
    const reason = overdue(this.state!.match, this.now());
    if (!reason) return;
    this.update((draft) => (draft.match.ended = reason));
    this.publish();
  }

  private absence(
    link: Link,
    command: Extract<Command, { type: 'missing' | 'return' | 'remove' }>,
  ): void {
    this.endIfLate();
    const now = this.now();
    const { match } = this.state!;
    const by = link.seat;
    if (!running(match)) return this.fail(link, 'refused');
    switch (command.type) {
      case 'missing': {
        const { seat } = command;
        // Two seats often report the same loss at the same time.
        if (match.away.some((item) => item.seat === seat))
          return this.show(link);
        if (!canReport(match, by, seat)) return this.fail(link, 'refused');
        if (!this.mayWrite(link)) return;
        this.update((draft) =>
          draft.match.away.push({ seat, since: now, gone: false }),
        );
        break;
      }
      case 'return': {
        const answer = canReturn(match, by);
        if (answer === 'removed') return this.fail(link, 'removed');
        if (answer === 'not-away' || !link.keys)
          return this.fail(link, 'refused');
        // Not limited: each needs a report before, and nobody may be kept out by many of them.
        this.update((draft) => {
          draft.match.away = draft.match.away.filter(({ seat }) => seat !== by);
        });
        for (const item of this.links.values())
          if (item.asks?.seat === by) item.asks = null;
        this.checkpoint();
        break;
      }
      case 'remove': {
        const { seat } = command;
        // The last request of another seat was faster.
        if (owesConsent(match, by) && match.removal?.seat === seat)
          return this.show(link);
        if (!canRemove(match, by, seat, now)) return this.fail(link, 'refused');
        const [away] = match.away;
        link.asks = { seat, since: away!.since };
        this.checkpoint();
        if (!allAsked(match, seat, this.asked(away!))) break;
        // The way back is closed here, durably. `publish` below is what lets seats consent.
        this.update((draft) => {
          draft.match.removal = { seat, since: now, consents: [] };
        });
        break;
      }
    }
    this.publish();
  }

  private async trust() {
    const { id, publicKey, match } = this.state!;
    const trust = { room: id, roomKey: publicKey, match: match.id };
    if (match.start && this.start?.id !== match.start.hash) {
      const known = await authenticate(
        text.encode(match.start.wire),
        webCryptoP256(crypto.subtle),
        trust,
      );
      this.start = known && asVerifiedStart(known);
    }
    return match.start && this.start ? { ...trust, start: this.start } : trust;
  }

  /** START, CONSENT and BASE evidence. Every signature is checked before anything is stored. */
  private async evidence(link: Link, wire: string): Promise<void> {
    const packet = await authenticate(
      text.encode(wire),
      webCryptoP256(crypto.subtle),
      await this.trust(),
    );
    if (!this.current(link) || !this.live()) return;
    if (!packet) return this.fail(link, 'refused');
    const { message, id } = packet;
    if ('body' in message)
      return message.body.kind === 'CONSENT' && message.body.seat === link.seat
        ? this.consent(link, { body: message.body, sig: message.sig })
        : this.fail(link, 'refused');
    if (message.kind === 'START_CERTIFICATE')
      return this.recordStart(link, message, id, wire);
    if (message.kind === 'BASE_CERTIFICATE')
      return this.recordOpening(link, message, id, wire);
    return this.fail(link, 'refused');
  }

  private recordStart(
    link: Link,
    { start, roster }: Message<'START_CERTIFICATE'>,
    hash: string,
    wire: string,
  ): void {
    const { match } = this.state!;
    const players = roster.body.members.map(({ seat }) => seat);
    if (match.start?.hash === hash) return;
    if (
      match.start ||
      match.id !== start.match ||
      !players.includes(link.seat) ||
      !roster.body.members.every((member) => {
        const seat = this.seat(member.seat);
        return (
          seat?.session === member.sessionGeneration &&
          seat.signingKey === member.signingKey
        );
      })
    )
      return this.fail(link, 'refused');
    const { information, authority } = start;
    this.update((draft) => {
      draft.match.start = { wire, hash, information, players };
      draft.match.epoch = {
        number: 1,
        members: players,
        authority,
        opening: hash,
      };
    });
    this.publish();
  }

  private async consent(
    link: Link,
    consent: Signed<Body<'CONSENT'>>,
  ): Promise<void> {
    this.endIfLate();
    const { match } = this.state!;
    if (canConsent(match, consent.body))
      this.update((draft) => {
        draft.match.removal!.consents.push(consent);
        draft.match.removal!.consents.sort(
          (left, right) => left.body.seat - right.body.seat,
        );
      });
    else if (
      !running(match) ||
      match.removal?.seat !== consent.body.removed ||
      match.epoch?.number !== consent.body.epoch
    )
      return this.fail(link, 'refused');
    // A repeated consent changes nothing, but it brings the GRANT again.
    await this.settleGrant();
  }

  /** Decides the GRANT when all consents are there, and sends the decided one. Safe to repeat. */
  private async settleGrant(): Promise<void> {
    const removal = this.state?.match.removal;
    if (!this.state || !removal) return;
    const certificate = {
      kind: 'CONSENT_CERTIFICATE',
      consents: removal.consents,
    } as const;
    const { sha256: digest } = webCryptoP256(crypto.subtle);
    const consents = await consentsHash(digest, certificate);
    // No await from this check to the write: one transaction, one GRANT per epoch.
    // If another consent arrived meanwhile, its own call goes on with the complete set.
    const { state } = this;
    if (
      state?.match.removal?.since !== removal.since ||
      state.match.removal.consents.length !== removal.consents.length
    )
      return;
    if (!state.match.grant) {
      const grant = nextGrant(state.match, state.id, consents);
      if (!grant) return;
      this.update((draft) => (draft.match.grant = grant));
      this.publish();
    }
    const pending = await this.pendingGrant();
    if (pending) this.sendWire(pending);
  }

  /** The decided GRANT with its consents, until its epoch opens. */
  private async pendingGrant(): Promise<Message<'EPOCH_GRANT'> | null> {
    const { grant, removal } = this.state!.match;
    if (!grant || !removal) return null;
    const { consents } = removal;
    return {
      kind: 'EPOCH_GRANT',
      grant: await this.sign(grant),
      certificate: { kind: 'CONSENT_CERTIFICATE', consents },
    };
  }

  /** All members signed the base: the new epoch is open, and a later change is possible. */
  private async recordOpening(
    link: Link,
    message: Message<'BASE_CERTIFICATE'>,
    opening: string,
    wire: string,
  ): Promise<void> {
    const pending = await this.pendingGrant();
    const grant = pending?.grant.body;
    const { sha256: digest } = webCryptoP256(crypto.subtle);
    const id = grant && (await bodyHash(digest, grant));
    if (!this.current(link) || !this.live()) return;
    const { match } = this.state!;
    // Repeated evidence of the epoch that is already open.
    if (match.epoch?.opening === opening) return;
    if (
      !grant ||
      !running(match) ||
      match.grant?.epoch !== grant.epoch ||
      match.start?.hash !== grant.start ||
      message.grant !== id ||
      message.epoch !== grant.epoch ||
      message.signatures.length !== grant.members.length ||
      !message.signatures.every(({ seat }, at) => seat === grant.members[at])
    )
      return this.fail(link, 'refused');
    this.update(
      (draft) => {
        openEpoch(draft.match, opening);
        // A lost owner cannot lead the room to its next match.
        if (draft.owner === grant.removed)
          draft.owner = heirOf(
            draft,
            (seat) => this.links.has(seat),
            grant.authority,
          );
      },
      { match: match.id, wires: [wireOf(pending), wire] },
    );
    this.publish();
  }

  // --- Relay ----------------------------------------------------------------------------------------

  /** Routes by seat and never looks into a payload. No rows, except two per lease. */
  private async relay(link: Link, bytes: Uint8Array): Promise<void> {
    const idle = bytes[4] === RELAY_IDLE;
    if (idle) bytes[4] = RELAY_BROADCAST;
    const frame = parseRelay(bytes);
    // A refused frame is paid by the room, as a text message is. A lease pays the others.
    const refuse = async (code: ErrorCode) => {
      if (await this.payFrame(link)) this.fail(link, code);
    };
    if (!frame || frame.from !== RELAY_BROADCAST) return refuse('format');
    if (this.env.RELAY !== 'on') return refuse('relay-off');
    if (!link.keys?.relay) return refuse('refused');
    const epoch = roles(this.state!.match);
    const { seat } = link;
    if (epoch && !epoch.members.includes(seat)) return refuse('removed');
    if (frame.epoch !== (epoch?.number ?? 1)) return refuse('epoch');
    const hub = this.hub();
    const others = [...this.links.values()]
      .filter(
        (item) =>
          item.seat !== seat &&
          item.keys?.relay &&
          (!epoch || epoch.members.includes(item.seat)),
      )
      .sort((left, right) => left.seat - right.seat);
    const targets =
      frame.to === RELAY_BROADCAST
        ? others
        : others.filter((item) => item.seat === frame.to);
    if (seat !== hub && frame.to !== hub) return refuse('offline');
    if (targets.length === 0 || targets.length !== frame.records.length)
      return refuse('offline');
    if (idle) {
      // Two of the three spare DO requests already reserved at creation (ledger.ts).
      // No lease purchase, renewal or debit of a game frame. Excess counts as abuse.
      if (!(this.traffic.idle > 0)) {
        await this.payFrame(link);
        return;
      }
      this.traffic.idle--;
      if (this.traffic.credit <= 0) return this.checkpoint();
    } else {
      if (this.traffic.credit <= 0 && !(await this.lease(link))) return;
      this.traffic.credit--;
    }
    this.checkpoint();
    targets.forEach((target, index) =>
      this.send(
        target,
        encodeRelay({ ...frame, from: seat, records: [frame.records[index]!] }),
      ),
    );
  }

  /** A frame that no lease covers counts like a text message. */
  private async payFrame(link: Link): Promise<boolean> {
    this.countMessage(link);
    this.checkpoint();
    const closed = this.overShare(link.seat) ?? (await this.afford());
    if (closed) this.overQuota(link, 'room', closed);
    return !closed;
  }

  private async lease(link: Link): Promise<boolean> {
    const now = this.now();
    const { match, leases, network } = this.state!;
    const closed = this.closedLane('relay');
    if (closed) {
      // Frames may still be on their way. Each socket is told once, the rest is dropped.
      const { until } = this.traffic.closed.relay!;
      const told = link.told === until;
      link.told = until;
      if ((await this.payFrame(link)) && !told)
        this.quota(link, 'relay', closed);
      return false;
    }
    const kind = leases.match === match.id ? 'renew' : 'first';
    // Holds later frames back, so that their order stays.
    const answer =
      leases.used >= ROOM_LEASES
        ? this.usedUp('room')
        : await this.ctx.blockConcurrencyWhile(() =>
            this.reserve((budget) => budget.reserve(kind, network)),
          );
    if (!answer.ok) {
      this.closeLane('relay', answer);
      for (const item of this.links.values()) {
        item.told = this.traffic.closed.relay!.until;
        this.quota(item, 'relay', answer);
      }
      this.checkpoint();
      return false;
    }
    this.update((draft) => {
      draft.scarce = answer.scarce;
      draft.leases = { used: draft.leases.used + 1, match: match.id };
      draft.allowance.rows--; // The lease pays for this row.
    });
    rollOver(this.traffic, now);
    this.traffic.credit = LEASE_FRAMES;
    return true;
  }

  // --- Closing --------------------------------------------------------------------------------------

  private hangUp(link: Link, code: number, reason: string): Promise<void> {
    close(link.socket, code, reason);
    return this.webSocketClose(link.socket);
  }

  override async webSocketClose(socket: WebSocket): Promise<void> {
    for (const [id, item] of this.knocks) {
      if (item !== socket) continue;
      // The knock keeps its place until its time is over, or knocking would be free.
      this.knocks.delete(id);
      return this.publish();
    }
    for (const [seat, link] of this.links) {
      if (link.socket !== socket) continue;
      this.links.delete(seat);
      this.publish();
      await this.publishRoster();
      if (this.links.size === 0) await this.emptied();
      return;
    }
  }

  override webSocketError(socket: WebSocket): Promise<void> {
    return this.webSocketClose(socket);
  }

  private async emptied(): Promise<void> {
    if (!this.state || this.state.emptySince !== null) return;
    this.rest();
    await this.wakeBy(expiry(this.state));
  }

  /** Nobody is connected any more, so no socket can carry the counters. */
  private rest(): void {
    this.update((draft) => {
      draft.emptySince = this.now();
      draft.allowance.rows += CLEANUP_ROWS;
      draft.traffic = structuredClone(this.traffic);
    });
  }
}
