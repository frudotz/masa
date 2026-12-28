import { FakeClock, Locks } from '../../lobby/test/clock';
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { canonical } from '@masa/game-engine';
import type { Json } from '@masa/game-sdk';
import type { RoomView, Start } from '@masa/lobby';
import * as lobby from '@masa/lobby';
import {
  bodyHash,
  consentsHash,
  encodeWire,
  openingHash,
  parseWire,
  signBody,
  startHash,
  webCryptoP256,
} from '@masa/protocol';
import type { Body, EpochRecord, Message, Signed } from '@masa/protocol';
import * as network from '../src/index';
import type { Game, Item, Match, MatchStore, SavedMatch } from '../src/index';
import { ToyGame } from './toy';

/** The code under test. A build with a rule broken on purpose can take its place. */
export const product = { ...network, ...lobby };
export type Product = typeof product;

const { subtle } = globalThis.crypto;
const sha256 = webCryptoP256(subtle).sha256;
const hex = (bytes: ArrayBuffer) => Buffer.from(bytes).toString('hex');
const newKey = () =>
  subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, [
    'sign',
    'verify',
  ]) as Promise<CryptoKeyPair>;
const rawKey = async (pair: CryptoKeyPair) =>
  hex(await subtle.exportKey('raw', pair.publicKey));

/** What a page does between two awaits. `stop` may end the page there. */
export type Moment = 'load' | 'save' | 'saved' | 'sign' | 'signed' | 'send';
type SignedRecord = { seat: number; body: Body };

/** One browser profile. It survives reloads, tabs do not. */
export class Profile {
  factory = new IDBFactory();
  locks = new Locks();
  constructor(
    readonly seat: number,
    readonly keys: CryptoKeyPair,
  ) {}
}

type Tab = {
  readonly profile: Profile;
  readonly match: Match;
  readonly game: ToyGame;
  alive: boolean;
  /** Resolves when the page ends. */
  readonly dead: Promise<null>;
  end(): void;
};

export type TableOptions = {
  readonly lib?: Product;
  /** Called at each moment of each page. Returning true ends that page there. */
  readonly crash?: (seat: number, moment: Moment) => boolean;
  /** Dice, one by one. Default 3, so nobody lands on a bonus field by surprise. */
  readonly roll?: () => number;
  readonly wrapStore?: (store: MatchStore, seat: number) => MatchStore;
  /** Another game than the toy. Called for each page that opens. */
  readonly play?: {
    readonly terms: Pick<Start, 'game' | 'information' | 'rules' | 'settings'>;
    readonly open: (start: Start, seat: number) => Game;
  };
};

/** Seats around one table: real keys, real store code on a fake IndexedDB, a fake star and room. */
export class Table {
  readonly clock = new FakeClock();
  /** Everything any seat ever signed in the match. */
  readonly signed: SignedRecord[] = [];
  /** Signatures that were made although the durable state did not allow them. */
  readonly violations: string[] = [];
  /** Every problem that a seat has shown, also if it healed since. */
  readonly problems: string[] = [];
  readonly messages: { from: number; to: number; items: Item[] }[] = [];
  readonly tabs = new Map<number, Tab>();
  online = true;
  private readonly inFlight = new Set<Promise<unknown>>();
  private consents: Signed<Body<'CONSENT'>>[] = [];
  private grant: Message<'EPOCH_GRANT'> | null = null;
  private proofs: Item[] = [];

  private constructor(
    readonly profiles: readonly Profile[],
    private readonly roomKeys: CryptoKeyPair,
    readonly certificate: Item,
    readonly start: string,
    public view: RoomView,
    readonly options: TableOptions,
  ) {
    this.opening = start;
  }

  static async create(size: number, options: TableOptions = {}) {
    const seats = Array.from({ length: size }, (_, seat) => seat);
    const profiles = await Promise.all(
      seats.map(async (seat) => new Profile(seat, await newKey())),
    );
    const roomKeys = await newKey();
    const roomKey = await rawKey(roomKeys);
    const roomPort = webCryptoP256(subtle, roomKeys.privateKey);
    const roster = await signBody(roomPort, {
      kind: 'ROSTER',
      room: 'ROOM',
      members: await Promise.all(
        profiles.map(async ({ seat, keys }) => ({
          seat,
          sessionGeneration: seat + 1,
          signingKey: await rawKey(keys),
          connectionGeneration: 1,
          relayKey: null,
        })),
      ),
    });
    const start: Start = {
      kind: 'START',
      room: 'ROOM',
      match: 'MATCH',
      roster: await bodyHash(sha256, roster.body),
      ...(options.play?.terms ?? {
        game: 'toy',
        rules: 1,
        settings: null,
        information: 'open',
      }),
      authority: 0,
    };
    const id = await startHash(sha256, start);
    const signatures = await Promise.all(
      profiles.map(async ({ seat, keys }) => {
        const port = webCryptoP256(subtle, keys.privateKey);
        const body = { kind: 'START_VOTE', room: 'ROOM', start: id, seat };
        const { sig } = await signBody(port, body as Body<'START_VOTE'>);
        return { seat, sig };
      }),
    );
    const certificate = encodeWire({
      kind: 'START_CERTIFICATE',
      start,
      roster,
      signatures,
    });
    const view: RoomView = {
      type: 'room',
      now: 0,
      room: 'ROOM',
      roomKey,
      you: 0,
      owner: 0,
      hub: 0,
      locked: false,
      relay: 'on',
      seats: seats.map((seat) => ({
        seat,
        name: 'Seat ' + seat,
        connection: 1,
        online: true,
      })),
      match: {
        id: 'MATCH',
        start: id,
        epoch: { number: 1, members: seats, authority: 0, open: true },
        away: [],
        removal: null,
        ended: null,
      },
    };
    return new Table(profiles, roomKeys, certificate, id, view, options);
  }

  /** All seats open the match and are linked to the hub. */
  static async playing(size: number, options: TableOptions = {}) {
    const table = await Table.create(size, options);
    for (const { seat } of table.profiles) await table.open(seat);
    for (const { seat } of table.profiles) table.link(seat);
    await table.idle();
    return table;
  }

  match(seat: number): Match {
    return this.tabs.get(seat)!.match;
  }
  game(seat: number): ToyGame {
    return this.tabs.get(seat)!.game;
  }
  get hub(): number {
    const { epoch } = this.view.match;
    return epoch!.authority;
  }

  /** Opens a page for this seat. Closes nothing: that is how a second tab comes to be. */
  async open(seat: number): Promise<Tab> {
    const profile = this.profiles[seat]!;
    const lib = this.options.lib ?? product;
    let resolve!: (value: null) => void;
    const dead = new Promise<null>((done) => (resolve = done));
    const tab = {
      profile,
      alive: true,
      dead,
      end() {
        tab.alive = false;
        resolve(null);
      },
    } as { -readonly [K in keyof Tab]: Tab[K] };
    const at = async (moment: Moment) => {
      if (tab.alive && this.options.crash?.(seat, moment)) tab.end();
      // A page that is gone never goes on. Its locks are free again.
      if (!tab.alive) await new Promise(() => undefined);
    };
    const database = new lib.Database(profile.factory);
    const plain = lib.matchStore(database);
    const store = this.options.wrapStore?.(plain, seat) ?? plain;
    const { room, roomKey, match } = this.view;
    const trust = { room, roomKey, match: match.id };
    const port = webCryptoP256(subtle, profile.keys.privateKey);
    const start = await lib.verifyStart(port, trust, this.certificate);
    const seats = this.view.seats.map((item) => item.seat);
    tab.game = await ToyGame.create(
      sha256,
      seats,
      this.options.roll ?? (() => 3),
    );
    const opened = lib.Match.open({
      start: start!,
      certificate: this.certificate,
      seat,
      trust,
      game: this.options.play?.open(start!.message.start, seat) ?? tab.game,
      clock: this.clock,
      locks: profile.locks,
      port: {
        ...port,
        sign: async (bytes) => {
          await at('sign');
          const [, , body] = JSON.parse(new TextDecoder().decode(bytes));
          await this.audit(profile, body as Body);
          const signature = await port.sign(bytes);
          await at('signed');
          return signature;
        },
      },
      store: {
        create: (saved) => store.create(saved),
        load: async (...input) => {
          await at('load');
          return store.load(...input);
        },
        save: async (...input) => {
          await at('save');
          const saved = await store.save(...input);
          await at('saved');
          return saved;
        },
        takeOver: async (...input) => {
          await at('save');
          const fence = await store.takeOver(...input);
          await at('saved');
          return fence;
        },
        // It changes nothing, so a page that ends here is one that ends at the next moment.
        holds: (...input) => store.holds(...input),
      },
      peers: {
        send: (batch) => {
          for (const [to, items] of batch) {
            if (tab.alive && this.options.crash?.(seat, 'send')) tab.end();
            if (tab.alive) this.post(seat, to, [...items]);
          }
        },
        later: (to, source) => {
          for (;;) {
            const items = source(4_000);
            if (!items || !tab.alive) break;
            if (this.options.crash?.(seat, 'send')) tab.end();
            if (tab.alive) this.post(seat, to, [...items]);
          }
        },
        report: (wire) => {
          if (!this.online || !tab.alive) return false;
          this.track(this.reported(wire));
          return true;
        },
        ask: () => undefined,
        changed: () => {
          const problem = tab.match?.problem;
          if (problem) this.problems.push(problem);
        },
      },
    });
    // A page may crash while it opens the match.
    const match_ = await Promise.race([opened, dead]);
    if (match_) {
      tab.match = match_;
      this.tabs.set(seat, tab as Tab);
      this.track(
        match_.observe({
          view: { ...this.view, you: seat },
          online: this.online,
        }),
        seat,
      );
    }
    return tab as Tab;
  }

  /** The page is gone at once. Its profile stays. */
  kill(seat: number): void {
    const tab = this.tabs.get(seat);
    if (!tab) return;
    tab.end();
    tab.match.close();
    this.tabs.delete(seat);
    tab.profile.locks = new Locks();
    this.unlink(seat);
  }
  async reload(seat: number): Promise<void> {
    this.kill(seat);
    await this.open(seat);
    this.link(seat);
  }
  /** Seats whose page crashed on its own. */
  crashed(): number[] {
    return [...this.tabs].flatMap(([seat, tab]) => (tab.alive ? [] : [seat]));
  }

  /** Links a guest to the hub, or every guest if `seat` is the hub. */
  link(seat: number): void {
    for (const [a, b] of this.pairs(seat)) {
      this.track(this.match(a).linked(b), a);
      this.track(this.match(b).linked(a), b);
    }
  }
  unlink(seat: number): void {
    for (const other of this.tabs.keys()) {
      if (other === seat) continue;
      this.track(this.match(other).unlinked(seat), other);
      if (this.tabs.has(seat))
        this.track(this.match(seat).unlinked(other), seat);
    }
  }
  private pairs(seat: number): [number, number][] {
    const others = [...this.tabs.keys()].filter((other) => other !== seat);
    return seat === this.hub
      ? others.map((other) => [seat, other])
      : others.includes(this.hub)
        ? [[seat, this.hub]]
        : [];
  }

  post(from: number, to: number, items: Item[]): void {
    this.messages.push({ from, to, items });
    const target = this.tabs.get(to);
    if (target?.alive) this.track(target.match.items(from, items), to);
  }

  /** Work of a page that ends is never finished, so it stops counting then. */
  track(work: Promise<unknown>, seat?: number): void {
    const dead = this.tabs.get(seat ?? -1)?.dead ?? new Promise(() => {});
    const settled = Promise.race([work, dead]).catch(() => undefined);
    this.inFlight.add(settled);
    void settled.then(() => this.inFlight.delete(settled));
  }
  /** Waits until nothing is on its way. */
  async idle(): Promise<void> {
    let quiet = 0;
    let last = -1;
    while (quiet < 6) {
      const activity = this.messages.length + this.signed.length;
      // Also work that a timer has started, and that nobody waits for.
      await Promise.all(
        [...this.tabs.values()].map(({ match, dead }) =>
          Promise.race([match['work'], dead]),
        ),
      );
      const busy = this.inFlight.size > 0;
      quiet = busy || activity !== last ? 0 : quiet + 1;
      last = activity;
      await new Promise((resolve) => setTimeout(resolve, busy ? 1 : 3));
    }
  }

  async act(seat: number, payload: Json = { type: 'roll' }): Promise<boolean> {
    const { match, dead } = this.tabs.get(seat)!;
    const work = match.act(payload);
    this.track(work, seat);
    const done = await Promise.race([work, dead]);
    await this.idle();
    return done ?? false;
  }
  /** Plays `moves` turns, or to the result. */
  async play(moves = Infinity): Promise<void> {
    for (let move = 0; move < moves; move++) {
      const { state } = this.match(this.hub);
      if (state.result || state.endReason) return;
      const { turn } = this.game(this.hub);
      if (!(await this.act(turn))) throw new Error(`Seat ${turn} cannot move`);
    }
  }

  // --- A stand-in for the room service ---------------------------------------------------------

  tell(match: Partial<RoomView['match']>): void {
    const now = this.clock.now();
    this.view = { ...this.view, now, match: { ...this.view.match, ...match } };
    this.show();
  }
  show(): void {
    const { view, online } = this;
    for (const [seat, tab] of this.tabs)
      this.track(
        tab.match.observe({ view: { ...view, you: seat }, online }),
        seat,
      );
  }
  private async reported(wire: Item): Promise<void> {
    const message = parseWire(wire)!.payload;
    if ('body' in message && message.body.kind === 'CONSENT') {
      const { body, sig } = message;
      const members = this.view.match.epoch!.members.filter(
        (seat) => seat !== body.removed,
      );
      if (!this.consents.some((item) => item.body.seat === body.seat))
        this.consents.push({ body, sig });
      if (this.consents.length < members.length || this.grant) return;
      this.consents.sort((a, b) => a.body.seat - b.body.seat);
      const certificate = {
        kind: 'CONSENT_CERTIFICATE',
        consents: this.consents,
      } as const;
      const { authority } = this.view.match.epoch!;
      const port = webCryptoP256(subtle, this.roomKeys.privateKey);
      const grant = await signBody(port, {
        kind: 'GRANT',
        room: body.room,
        start: body.start,
        epoch: body.epoch + 1,
        removed: body.removed,
        members,
        authority: members.includes(authority) ? authority : members[0]!,
        consents: await consentsHash(sha256, certificate),
        previousOpening: this.opening,
      });
      this.grant = { kind: 'EPOCH_GRANT', grant, certificate };
      this.proofs.push(encodeWire(this.grant));
      this.tell({
        epoch: {
          number: grant.body.epoch,
          members,
          authority: grant.body.authority,
          open: false,
        },
      });
      for (const [seat, tab] of this.tabs) {
        this.track(tab.match.proof(this.proofs.at(-1)!), seat);
        if (seat !== this.hub && members.includes(seat)) this.link(seat);
      }
    }
    if ('kind' in message && message.kind === 'BASE_CERTIFICATE') {
      if (!this.grant) return;
      this.opening = await openingHash(sha256, message);
      this.proofs.push(wire);
      this.consents = [];
      this.grant = null;
      const epoch = { ...this.view.match.epoch!, open: true };
      this.tell({ epoch, away: [], removal: null });
    }
  }
  private opening: string;
  /** What a returning seat gets from the room. */
  prove(seat: number): void {
    for (const wire of this.proofs)
      this.track(this.match(seat).proof(wire), seat);
  }

  /** The page of `seat` is gone, and a member told the room. */
  async lose(seat: number): Promise<void> {
    this.kill(seat);
    const { away } = this.view.match;
    if (!away.some((item) => item.seat === seat))
      this.tell({
        away: [
          ...away,
          { seat, since: this.clock.now(), gone: false, asked: [] },
        ],
      });
    await this.idle();
  }
  async comeBack(seat: number): Promise<void> {
    await this.open(seat);
    this.link(seat);
    const { away } = this.view.match;
    this.tell({ away: away.filter((item) => item.seat !== seat) });
    this.prove(seat);
    await this.idle();
  }
  /** The room closes the way back of `seat`, and everybody else agrees. */
  async goOnWithout(seat: number): Promise<void> {
    this.tell({ removal: { seat, since: this.clock.now() } });
    await this.idle();
    for (const [other, { match }] of this.tabs)
      this.track(match.agree(seat), other);
    await this.idle();
  }

  // --- Checks ----------------------------------------------------------------------------------

  /** Reads what is durable at the moment of signing, past all code under test. */
  private async audit(profile: Profile, body: Body): Promise<void> {
    this.signed.push({ seat: profile.seat, body });
    const saved = await this.durable(profile);
    const record = saved?.record;
    const allowed = record && isAllowed(record, saved.action, body);
    if (!allowed) this.violations.push(`${profile.seat} signed ${body.kind}`);
  }
  async durable(profile: Profile): Promise<SavedMatch | undefined> {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = profile.factory.open('masa');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return new Promise((resolve) => {
      const request = database
        .transaction('matches')
        .objectStore('matches')
        .get(this.start);
      request.onsuccess = () => {
        database.close();
        resolve(request.result);
      };
    });
  }
  /** J2: two different entries or votes for one epoch and revision. */
  equivocations(): string[] {
    const first = new Map<string, string>();
    return this.signed.flatMap(({ seat, body }) => {
      if (body.kind !== 'ENTRY' && body.kind !== 'VOTE') return [];
      const revision =
        body.kind === 'ENTRY' ? body.revision : body.tip.revision;
      const key = [seat, body.kind, body.epoch, revision].join(' ');
      const value = JSON.stringify(body);
      if (!first.has(key)) first.set(key, value);
      return first.get(key) === value ? [] : [key];
    });
  }
}

function isAllowed(
  record: EpochRecord,
  action: SavedMatch['action'],
  body: Body,
): boolean {
  const equals = (stored: Body | null | undefined) =>
    stored ? canonical(stored) === canonical(body) : false;
  switch (body.kind) {
    case 'ENTRY':
      return equals(record.localVote?.body);
    case 'VOTE':
      return record.localVote?.tip.hash === body.tip.hash && !record.consent;
    case 'CONSENT':
      return equals(record.consent);
    case 'BASE':
      return equals(record.localBase);
    case 'ACTION':
      return action?.revision === body.revision;
    default:
      return false;
  }
}

/** Every live seat has the same log, and the game saw each entry once. */
export function agreement(table: Table) {
  return [...table.tabs.values()].map(({ match, game }) => ({
    seat: match.state.seat,
    head: match.state.head.hash,
    revision: match.state.head.revision,
    applied: game.applied.length,
  }));
}

export { FakeClock, Locks };
