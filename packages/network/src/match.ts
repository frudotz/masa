import { canonicalBytes } from '@masa/game-engine';
import type { Json } from '@masa/game-sdk';
import type { Clock, RoomView } from '@masa/lobby';
import {
  authenticate,
  bodyHash,
  encodeWire,
  parseWire,
  prepareAuthorityEntry,
  restoreEpoch,
  signBody,
  signingIntents,
  startEpoch,
  transitionEpoch,
  WIRE_LIMITS,
} from '@masa/protocol';
import type {
  Body,
  CommittedEntry,
  EpochEvent,
  EpochState,
  Message,
  RoomTrust,
  Signed,
  SignaturePort,
  Tip,
  VerifiedStart,
  WireMessage,
} from '@masa/protocol';
import { ITEM_BYTES, pair, readPair } from './packet';
import type { Item } from './packet';
import type { MatchStore, PendingAction, Secret, Times } from './store';

/** ADR-0003. The room service keeps the same limits. These also hold when it cannot be reached. */
export const ABSENCE_MS = 120_000;
export const AGREEMENT_MS = 30_000;
/** Time for the room's own decision to arrive before this seat ends the match alone. */
const VERDICT_MS = 5_000;
/**
 * The one rule against standing still: a seat whose next step is owed by another seat, or by its own
 * disk, asks again after this time, then after twice as long and so on. Any progress starts anew.
 */
export const STALL = { ms: 4_000, tries: 5 };
/** A seat gets the rows it asks for at most this often over one link. */
const ANSWER_MS = 2_000;
/** Two for each change of members, and at most two changes. The rest is room for a wrong room. */
const EVIDENCE = 16;

/** Where the next entry goes, and who still plays. */
export type Position = {
  readonly start: string;
  readonly epoch: number;
  readonly revision: number;
  readonly at: number;
  readonly members: readonly number[];
};
export type Decision = {
  /** Digest of the event, made with `eventDigest`. */
  readonly event: string;
  readonly result: Body<'ENTRY'>['result'];
  /** Facts, salt and private engine entry. Stored together with the draft and never sent as it is. */
  readonly secret: Json;
};
/** The rules of one match, as the game runtime provides them. */
export interface Game {
  /**
   * Authority only. Null refuses the action. With `action` null it may make an entry that nobody
   * asked for, such as skipping a seat that is out, or return null if there is none to make.
   */
  decide(
    position: Position,
    action: Body<'ACTION'> | null,
  ): Promise<Decision | null>;
  /** The part of the secret that `seat` needs to check the entry. */
  detail(secret: Json, seat: number): Json;
  /** Every other seat: does this entry follow from the rules? Never throws for bad input. */
  check(
    position: Position,
    entry: Body<'ENTRY'>,
    action: Body<'ACTION'> | null,
    detail: Json,
  ): Promise<boolean>;
  /** Each committed entry once and in order, also when a stored match is loaded. */
  apply(
    position: Position,
    entry: Body<'ENTRY'>,
    action: Body<'ACTION'> | null,
    secret: Json,
  ): Promise<void>;
}

export type MatchPeers = {
  /** At most once and in order. After each `linked` the match sends what is still needed. */
  send(batch: ReadonlyMap<number, readonly Item[]>): void;
  /** Evidence for the room service. False if it cannot be reached. */
  report(wire: Item): boolean;
  /** Asks the room service for its state. */
  ask(): void;
  changed(): void;
};
export type MatchOptions = {
  readonly start: VerifiedStart;
  readonly certificate: Item;
  readonly seat: number;
  readonly port: SignaturePort;
  readonly trust: Omit<RoomTrust, 'start'>;
  readonly store: MatchStore;
  readonly locks: Pick<LockManager, 'request'>;
  readonly game: Game;
  readonly clock: Clock;
  readonly peers: MatchPeers;
};

export type MatchProblem =
  /** The browser could not write. Nothing was signed. It stays until a write works again. */
  | 'storage'
  /** The stored match is gone. This seat must not sign on. */
  | 'store-lost'
  /** The host proposed something the rules do not allow. */
  | 'entry-refused'
  /** The game module failed on a committed entry. */
  | 'game-failed';

/** What the room and the links say about who is there. */
export type Presence = {
  readonly view: RoomView | null;
  /** The room service is connected, so its list of absent seats counts. */
  readonly online: boolean;
};

type Question = { readonly epoch: number; readonly tip: Tip };
type Link = {
  /** Messages the seat already got over this link. */
  readonly sent: Set<string>;
  answered: { readonly epoch: number; readonly at: number } | null;
  /** The newest question that has to wait. */
  waiting: Question | null;
  cancel: () => void;
};

const note = (value: Json): Item => canonicalBytes(value);
const decoder = new TextDecoder();
/** What a proposal leaves of one item. */
const DETAIL_BYTES = ITEM_BYTES - WIRE_LIMITS.bytes - 5;
/** Only tabs that keep taking the lock from each other get this far. */
const TAKE_OVERS = 3;
const current = (state: EpochState) => state.epochs.at(-1)!;
const proofKey = ({ kind, epoch, tip }: NonNullable<EpochState['headProof']>) =>
  `proof ${kind} ${epoch} ${tip.hash}`;

/**
 * Runs the epoch machine of one match for one seat. Every step is: load the durable state, change
 * it, wait until the write is complete, load it again, and only then sign what it allows. All
 * outgoing messages are derived from that state, so a restart at any point just repeats some.
 */
export class Match {
  state: EpochState;
  action: PendingAction | null = null;
  problem: MatchProblem | null = null;
  /** Counts own actions the host refused. */
  refusals = 0;
  private version = 0;
  private applied = 0;
  private readonly secrets = new Map<string, Json>();
  private work: Promise<unknown> = Promise.resolve();
  private over = false;
  private times: Times = { away: [], recovery: null };
  /** Fence of the durable state, and the one this tab has set. */
  private storedFence = 0;
  private fence: number | null = null;
  /** A signature was made in this step and has not left yet. */
  private signed = false;
  private readonly links = new Map<number, Link>();
  private outbox = new Map<number, Item[]>();
  private readonly inbox = new Map<number, Signed<Body<'ACTION'>>>();
  /** The newest BASE signature of each seat. An honest seat makes one for each epoch. */
  private readonly bases = new Map<
    number,
    { readonly epoch: number; readonly key: string; readonly sig: string }
  >();
  /** GRANT and BASE certificates. They may come before this seat is ready for them. */
  private readonly evidence: {
    readonly epoch: number;
    readonly text: string;
    readonly wire: Item;
  }[] = [];
  private readonly reported = new Set<string>();
  private presence: Presence = { view: null, online: false };
  private agreed: number | null = null;
  /** How far the hub says it is. Only a reason to ask it. */
  private claimed = { hub: -1, epoch: 0, revision: 0 };
  private opened = 1;
  private stall = { key: '', tries: 0, armed: false, cancel: () => {} };
  private timer: { due: number; cancel: () => void } | null = null;
  private readonly trust: RoomTrust;

  private constructor(private readonly options: MatchOptions) {
    this.state = startEpoch(options.start, options.seat);
    this.trust = { ...options.trust, start: options.start };
  }

  static async open(options: MatchOptions): Promise<Match> {
    const match = new Match(options);
    const { history, ...record } = match.state;
    void history;
    await options.store.create({
      start: options.start.id,
      room: options.trust.room,
      certificate: options.certificate,
      version: 1,
      fence: 0,
      record,
      action: null,
      times: match.times,
    });
    await match.run(async () => undefined);
    return match;
  }

  get start(): string {
    return this.options.start.id;
  }
  get game(): string {
    return this.options.start.message.start.game;
  }
  /** The seat that collects signatures: the authority of the newest granted epoch. */
  get hub(): number {
    return (
      this.state.recovery?.message.grant.body.authority ??
      current(this.state).authority
    );
  }
  /** Local time at which the match ends unless something changes. */
  get deadline(): number | null {
    const { state } = this;
    if (state.result || state.endReason) return null;
    if (state.phase === 'recovering')
      return (this.times.recovery ?? this.options.clock.now()) + ABSENCE_MS;
    if (state.phase !== 'paused') return null;
    const { view } = this.presence;
    const removal = view?.match.removal;
    const limits = state.absent.map((seat) =>
      seat === state.removable && removal
        ? this.local(removal.since) + AGREEMENT_MS
        : this.since(seat) + ABSENCE_MS,
    );
    return limits.length > 0 ? Math.min(...limits) : null;
  }
  /** When this seat noticed the absence, or the room was told, whichever the room knows. */
  since(seat: number): number {
    const away = this.presence.view?.match.away.find(
      (item) => item.seat === seat,
    );
    return away
      ? this.local(away.since)
      : (this.noticed(seat) ?? this.options.clock.now());
  }

  private noticed(seat: number): number | undefined {
    return this.times.away.find(([other]) => other === seat)?.[1];
  }

  // --- Input -------------------------------------------------------------------------------

  /** Stores a move of this seat, then signs and sends it. False if no move is possible now. */
  act(payload: Json): Promise<boolean> {
    return this.run(async () => {
      const { state } = this;
      if (
        state.phase !== 'playing' ||
        state.result ||
        this.action ||
        state.localVote
      )
        return false;
      if (!current(state).members.includes(this.options.seat)) return false;
      const revision = state.head.revision + 1;
      await this.save(state, [], null, { revision, payload });
      return true;
    }).then((done) => done === true);
  }

  /** Agrees to go on without the seat whose way back the room has closed. */
  agree(seat: number | null): Promise<unknown> {
    // At once: no step may go on with the choice for an earlier absence.
    this.agreed = seat;
    return this.run(async () => undefined);
  }

  items(from: number, items: readonly Item[]): Promise<unknown> {
    return this.run(async () => {
      if (!this.isPlayer(from)) return;
      for (const item of items) {
        await this.receive(from, item);
        await this.settle();
      }
    });
  }

  /** GRANT and BASE certificate from the room service. */
  proof(wire: Item): Promise<unknown> {
    return this.run(async () => {
      const message = parseWire(wire)?.payload;
      if (!message || !('kind' in message)) return;
      const epoch =
        message.kind === 'EPOCH_GRANT'
          ? message.grant.body.epoch
          : message.kind === 'BASE_CERTIFICATE'
            ? message.epoch
            : 0;
      const text = decoder.decode(wire);
      if (
        epoch > current(this.state).number &&
        this.evidence.length < EVIDENCE &&
        !this.evidence.some((item) => item.text === text)
      )
        this.evidence.push({ epoch, text, wire });
    });
  }

  /** A link is new, or came back: whatever was sent before may be lost. */
  linked(seat: number): Promise<unknown> {
    // Somebody who came to the room after START is no part of this match and learns nothing of it.
    if (!this.isPlayer(seat)) return Promise.resolve();
    return this.run(async () => {
      this.links.get(seat)?.cancel();
      const cancel = () => {};
      const link = { sent: new Set<string>(), answered: null };
      this.links.set(seat, { ...link, waiting: null, cancel });
      this.stall.tries = 0;
      this.sync(seat);
    });
  }

  unlinked(seat: number): Promise<unknown> {
    this.links.get(seat)?.cancel();
    this.links.delete(seat);
    return this.run(async () => undefined);
  }

  observe(presence: Presence): Promise<unknown> {
    if (presence.online && !this.presence.online) this.reported.clear();
    this.presence = presence;
    return this.run(async () => undefined);
  }

  /** The room failed to store evidence, so it is sent again. */
  repeatReports(): Promise<unknown> {
    this.reported.clear();
    return this.run(async () => undefined);
  }

  /** Asks everybody for what this seat may have missed. Repairs a storage problem. */
  retry(): Promise<unknown> {
    this.stall.tries = 0;
    return this.ask([...this.links.keys()]);
  }

  private ask(seats: readonly number[]): Promise<unknown> {
    return this.run(async () => {
      // Only a write can show that the disk takes one again. Asking others is useless before that.
      if (this.problem === 'storage')
        await this.save(this.state, [], null, this.action);
      for (const seat of seats) {
        const link = this.links.get(seat);
        if (!link) continue;
        link.sent.clear();
        this.sync(seat);
      }
    });
  }

  /** Whether the START names this seat. Others get nothing of the match. */
  isPlayer(seat: number): boolean {
    const { members } = this.options.start.message.roster.body;
    return members.some((member) => member.seat === seat);
  }

  close(): void {
    this.over = true;
    this.stall.cancel();
    for (const link of this.links.values()) link.cancel();
    this.timer?.cancel();
    this.timer = null;
  }

  // --- One step at a time ----------------------------------------------------------------------

  /** Serial in this tab by the chain, and across tabs by the lock. */
  private run<T>(work: () => Promise<T>): Promise<T | null> {
    const next = this.work.then(async () => {
      if (this.over || this.problem === 'store-lost') return null;
      let done: { readonly result: T } | null = null;
      try {
        for (let tries = 0; tries < TAKE_OVERS; tries++)
          try {
            const result = await this.options.locks.request(
              'masa-match:' + this.start,
              async () => {
                this.signed = false;
                await this.enter();
                done ??= { result: await work() };
                await this.appear();
                await this.settle();
                await this.collect();
                if (this.signed) await this.guard();
                return done.result;
              },
            );
            return result;
          } catch (error) {
            // What this tab was about to send may belong to an older state.
            this.outbox = new Map();
            for (const { sent } of this.links.values()) sent.clear();
            if (!(error instanceof Overtaken)) throw error;
          }
        return null;
      } catch (error) {
        this.problem = error instanceof MatchError ? error.problem : 'storage';
        return null;
      } finally {
        this.deliver();
        this.watch();
        if (!this.over) this.options.peers.changed();
      }
    });
    // Whatever a callback throws, the next step still runs.
    this.work = next.catch(() => undefined);
    return next;
  }

  /** This tab has the lock now. If another one had it since, that one must not sign any more. */
  private async enter(): Promise<void> {
    for (;;) {
      await this.read();
      if (this.storedFence === this.fence) return;
      const { store } = this.options;
      const fence = await store.takeOver(this.start, this.version);
      if (fence === null) continue;
      this.version++;
      this.storedFence = this.fence = fence;
      return;
    }
  }

  /** The lock alone is not enough: a page that stood still may have lost it without noticing. */
  private async guard(): Promise<void> {
    const { store } = this.options;
    if (!(await store.holds(this.start, this.version, this.fence!)))
      throw new Overtaken();
  }

  /** Loads the durable state and gives new committed entries to the game. */
  private async read(): Promise<void> {
    const known = this.version === 0 ? [] : this.state.history;
    const saved = await this.options.store.load(this.start, known.length);
    if (!saved) throw new MatchError('store-lost');
    for (const { hash, value } of saved.secrets) this.secrets.set(hash, value);
    const history = [...known, ...saved.rows];
    const { head } = saved.record;
    if (this.version === 0) this.state = restoreEpoch(saved.record, history);
    else if (
      history.length !== head.revision ||
      (history.at(-1)?.tip.hash ?? this.start) !== head.hash
    )
      throw new MatchError('store-lost');
    else this.state = { ...saved.record, history };
    this.version = saved.version;
    this.storedFence = saved.fence;
    this.action = saved.action;
    this.times = saved.times;
    for (; this.applied < history.length; this.applied++)
      await this.apply(history[this.applied]!);
  }

  private async apply({ tip, signed, action }: CommittedEntry): Promise<void> {
    const { epoch, revision, at } = signed.body;
    const secret = this.secrets.get(tip.hash);
    const members = this.state.epochs.find(
      ({ number }) => number === epoch,
    )!.members;
    const position = { start: this.start, epoch, revision, at, members };
    try {
      if (secret === undefined) throw new Error('Missing secret');
      await this.options.game.apply(
        position,
        signed.body,
        action?.body ?? null,
        secret,
      );
    } catch {
      throw new MatchError('game-failed');
    }
  }

  /** The only write. It resolves after the transaction is complete and the state was read back. */
  private async save(
    state: EpochState,
    append: readonly CommittedEntry[],
    secret: Secret | null,
    action: PendingAction | null,
  ): Promise<boolean> {
    const { history, ...record } = state;
    void history;
    const now = this.options.clock.now();
    const times = {
      away: state.absent.map(
        (seat) => [seat, this.noticed(seat) ?? now] as const,
      ),
      recovery:
        state.phase === 'recovering' ? (this.times.recovery ?? now) : null,
    };
    const change = { record, append, secret, action, times };
    const saved = await this.options.store.save(
      this.start,
      this.version,
      change,
    );
    if (saved && this.problem === 'storage') this.problem = null;
    await this.read();
    return saved;
  }

  private async step(event: EpochEvent, secret: Secret | null = null) {
    for (;;) {
      const effect = transitionEpoch(this.state, event);
      if (effect.kind === 'none') return false;
      const { state, append } = effect;
      // The move is settled once its revision is committed, whoever's entry that was.
      const action =
        this.action && this.action.revision > state.head.revision
          ? this.action
          : null;
      if (await this.save(state, append, secret, action)) return true;
      // Another tab was faster. `save` has read its state, so decide again.
    }
  }

  private async sign<B extends Body>(body: B): Promise<Signed<B>> {
    await this.guard();
    this.signed = true;
    return signBody(this.options.port, body);
  }

  /** Feeds a message to the machine. Own messages are checked like everybody else's. */
  private async take(
    message: WireMessage | Item,
    checked = false,
    secret: Secret | null = null,
  ): Promise<boolean> {
    const wire = message instanceof Uint8Array ? message : encodeWire(message);
    const packet = await authenticate(wire, this.options.port, this.trust);
    return packet
      ? this.step({ kind: 'receive', packet, gameChecked: checked }, secret)
      : false;
  }

  // --- Messages from other seats -----------------------------------------------------------------

  private async receive(from: number, item: Item): Promise<void> {
    const [wire, second] = readPair(item) ?? [item];
    const detail = second && readNote(second)?.['detail'];
    if (!isWire(wire)) {
      const refused = readNote(wire)?.['refused'];
      if (from === this.hub && this.action && refused === this.action.revision)
        await this.refuse();
      return;
    }
    const packet = await authenticate(wire, this.options.port, this.trust);
    if (!packet) return;
    const { message } = packet;
    if ('body' in message) {
      const { body, sig } = message;
      if (body.kind === 'ACTION') {
        if (body.seat === from) this.inbox.set(from, { body, sig });
        return;
      }
      if (body.kind === 'BASE') {
        const { epoch, grant, tip } = body;
        const key = `${grant} ${tip.hash}`;
        if (body.seat === from && epoch > current(this.state).number)
          this.bases.set(from, { epoch, key, sig });
        return;
      }
    } else if (message.kind === 'SYNC') {
      this.claim(from, message.epoch, message.tip.revision);
      return this.answer(from, message);
    } else if (message.kind === 'PROPOSAL') {
      const { epoch, revision } = message.entry.body;
      this.claim(from, epoch, revision - 1);
      return this.proposed(wire, message, packet.id, detail);
    } else if (message.kind === 'VOTE_CERTIFICATE')
      this.claim(from, message.epoch, message.tip.revision);
    await this.step({ kind: 'receive', packet });
  }

  private claim(from: number, epoch: number, revision: number): void {
    if (from !== this.hub) return;
    const claimed =
      this.claimed.hub === from ? this.claimed : { epoch: 0, revision: 0 };
    this.claimed = {
      hub: from,
      epoch: Math.max(claimed.epoch, epoch),
      revision: Math.max(claimed.revision, revision),
    };
  }
  private get isBehind(): boolean {
    const { hub, epoch, revision } = this.claimed;
    const { state } = this;
    return (
      hub === this.hub &&
      (epoch > current(state).number || revision > state.head.revision)
    );
  }

  private async proposed(
    wire: Item,
    { entry, action }: Message<'PROPOSAL'>,
    hash: string,
    detail: Json | undefined,
  ): Promise<void> {
    const { state } = this;
    const { body } = entry;
    if (state.seen.some((item) => item.checked && item.tip.hash === hash))
      return; // `duty` votes on it as soon as this seat may vote.
    const position = this.position(body.at);
    const fits =
      detail !== undefined &&
      body.seat === current(state).authority &&
      body.revision === position.revision &&
      body.previous === state.head.hash &&
      body.epoch === position.epoch &&
      body.at >= this.lastTime();
    const checked =
      fits &&
      (await this.options.game.check(
        position,
        body,
        action?.body ?? null,
        detail,
      ));
    if (fits && !checked) this.problem = 'entry-refused';
    // Also unchecked: a second entry for one revision is evidence against its signer.
    const secret = checked
      ? { revision: body.revision, hash, value: detail }
      : null;
    await this.take(wire, checked, secret);
  }

  /** Sends the rows a seat is missing. After them it gets everything that is still open. */
  private answer(from: number, { epoch: asked, tip }: Question): void {
    const link = this.links.get(from);
    if (!link) return;
    const { clock } = this.options;
    const epoch = Math.min(asked, current(this.state).number);
    const { answered, sent } = link;
    const wait = answered ? answered.at + ANSWER_MS - clock.now() : 0;
    // A seat may ask again at once only after it got into a newer epoch.
    if (answered && epoch <= answered.epoch && wait > 0) {
      if (!link.waiting)
        link.cancel = clock.after(wait, () => {
          void this.run(async () => {
            const { waiting } = link;
            link.waiting = null;
            if (waiting && this.links.get(from) === link)
              this.answer(from, waiting);
          });
        });
      link.waiting = { epoch, tip };
      return;
    }
    link.answered = { epoch, at: clock.now() };
    sent.clear();
    const { history } = this.state;
    const known = history[tip.revision - 1]?.tip.hash ?? this.start;
    if (tip.revision >= history.length || known !== tip.hash) return;
    for (const { signed, action, proof } of history.slice(tip.revision)) {
      this.propose(from, signed, action);
      this.post(from, encodeWire(proof));
      sent.add(proofKey(proof));
    }
  }

  private propose(
    seat: number,
    entry: Signed<Body<'ENTRY'>>,
    action: Signed<Body<'ACTION'>> | null,
    hash = this.state.history[entry.body.revision - 1]?.tip.hash,
  ): void {
    const secret = this.secrets.get(hash ?? '');
    if (secret === undefined) return;
    // A proposal without its detail cannot be checked, so the two are never apart.
    const wire = encodeWire({ kind: 'PROPOSAL', entry, action });
    this.post(seat, pair(wire, this.detail(secret, seat)));
  }

  private detail(secret: Json, seat: number): Item {
    return note({ detail: this.options.game.detail(secret, seat) });
  }

  private sync(seat: number): void {
    const { state } = this;
    const { room, start } = state;
    this.post(
      seat,
      encodeWire({
        kind: 'SYNC',
        room,
        start,
        epoch: current(state).number,
        tip: state.head,
      }),
    );
  }

  private post(seat: number, item: Item): void {
    const items = this.outbox.get(seat);
    if (items) items.push(item);
    else this.outbox.set(seat, [item]);
  }

  // --- Duties that follow from the durable state ---------------------------------------------------

  private async settle(): Promise<void> {
    while (await this.duty());
  }

  /** Does one thing the state asks for. True if the state changed. */
  private async duty(): Promise<boolean> {
    for (const [index, { epoch, wire }] of this.evidence.entries())
      if (epoch <= current(this.state).number) {
        this.evidence.splice(index, 1);
        return true;
      } else if (await this.take(wire)) return true;
    const { state } = this;
    const { seat } = this.options;
    const { members, authority } = current(state);

    // Only what `signingIntents` allows for the state that was read back is ever signed.
    for (const body of signingIntents(state)) {
      const vote = state.localVote;
      if (!vote?.authorityDraft) break;
      if (
        body.kind === 'ENTRY' &&
        !state.seen.some(
          (item) => item.checked && item.tip.hash === vote.tip.hash,
        )
      ) {
        const entry = await this.sign(body);
        const message = {
          kind: 'PROPOSAL',
          entry,
          action: vote.action,
        } as const;
        if (await this.take(message, true)) return true;
      }
      if (
        body.kind === 'VOTE' &&
        !state.votes.some((item) => item.body.seat === seat) &&
        (await this.take(await this.sign(body)))
      )
        return true;
    }
    if (seat === authority) {
      const certificate = voteCertificate(state);
      if (certificate && (await this.take(certificate))) return true;
    }
    if (state.phase === 'recovering') {
      if (!state.localBase) return this.step({ kind: 'choose-base' });
      const certificate = seat === this.hub && (await this.baseCertificate());
      if (certificate && (await this.take(certificate))) return true;
    }
    if (
      state.removable !== null &&
      this.agreed === state.removable &&
      (await this.step({ kind: 'consent' }))
    )
      return true;
    const free =
      state.phase === 'playing' &&
      !state.localVote &&
      !state.result &&
      !state.consent;
    if (!free || !members.includes(seat)) return false;
    // An entry that came while this seat was paused still needs its vote.
    const waiting = state.seen.find(
      ({ checked, signed: { body } }) =>
        checked && body.epoch === current(state).number,
    );
    if (waiting) {
      const { signed: entry, action } = waiting;
      return this.take({ kind: 'PROPOSAL', entry, action }, true);
    }
    return seat === authority ? this.offer() : false;
  }

  /** The authority makes the next entry: its own bookkeeping, its own move, or a guest's. */
  private async offer(): Promise<boolean> {
    const { game, seat } = this.options;
    const position = this.position(
      Math.max(this.options.clock.now(), this.lastTime()),
    );
    const own = await game.decide(position, null);
    if (own) return this.draft(position, own, null);
    const action = this.ownAction();
    if (action) {
      const signed = await this.sign(action);
      const decision = await game.decide(position, action);
      if (decision) return this.draft(position, decision, signed);
      await this.refuse();
      return true;
    }
    for (const [from, signed] of this.inbox) {
      this.inbox.delete(from);
      const { body } = signed;
      if (
        from === seat ||
        body.epoch !== position.epoch ||
        body.revision !== position.revision ||
        body.previous !== this.state.head.hash ||
        body.actionId !== body.revision ||
        !position.members.includes(from)
      )
        continue;
      const decision = await game.decide(position, body);
      if (decision) return this.draft(position, decision, signed);
      this.post(from, note({ refused: body.revision }));
    }
    return false;
  }

  private async draft(
    { epoch, revision, at }: Position,
    { event, result, secret }: Decision,
    action: Signed<Body<'ACTION'>> | null,
  ): Promise<boolean> {
    const { room, start, head } = this.state;
    const { port, seat } = this.options;
    const draft = await prepareAuthorityEntry(
      port.sha256,
      {
        kind: 'ENTRY',
        room,
        start,
        epoch,
        revision,
        previous: head.hash,
        seat,
        at,
        actor: action?.body.seat ?? null,
        input: action && (await bodyHash(port.sha256, action.body)),
        event,
        result,
      },
      action,
    );
    // The secret has to be there whenever the draft is, or a restart could not explain the entry.
    const { hash } = draft.tip;
    // Found out later, no other seat could ever get this entry.
    const { members } = current(this.state);
    if (members.some((seat) => this.detail(secret, seat).length > DETAIL_BYTES))
      throw new MatchError('game-failed');
    return this.step(
      { kind: 'offer', draft },
      { revision, hash, value: secret },
    );
  }

  private async refuse(): Promise<void> {
    await this.save(this.state, [], null, null);
    this.refusals++;
  }

  /** The stored move, if it still fits. A new epoch only changes the epoch it is signed for. */
  private ownAction(): Body<'ACTION'> | null {
    const { action, state } = this;
    if (
      !action ||
      state.phase !== 'playing' ||
      state.localVote ||
      action.revision !== state.head.revision + 1
    )
      return null;
    return {
      kind: 'ACTION',
      room: state.room,
      start: state.start,
      epoch: current(state).number,
      revision: action.revision,
      previous: state.head.hash,
      seat: this.options.seat,
      actionId: action.revision,
      payload: action.payload,
    };
  }

  private position(at: number): Position {
    const { number: epoch, members } = current(this.state);
    const revision = this.state.head.revision + 1;
    return { start: this.start, epoch, revision, at, members };
  }

  private lastTime(): number {
    return this.state.history.at(-1)?.signed.body.at ?? 0;
  }

  private async baseCertificate(): Promise<Message<'BASE_CERTIFICATE'> | null> {
    const { recovery, localBase } = this.state;
    if (!recovery || !localBase) return null;
    const { room, start, epoch, grant, tip } = localBase;
    const key = `${grant} ${tip.hash}`;
    const signatureOf = (seat: number) => {
      const base = this.bases.get(seat);
      return base?.key === key ? base.sig : undefined;
    };
    const { members } = recovery.message.grant.body;
    if (!members.every((seat) => seat === localBase.seat || signatureOf(seat)))
      return null;
    const own = await this.sign(localBase);
    const signatures = members.map((seat) => ({
      seat,
      sig: seat === localBase.seat ? own.sig : signatureOf(seat)!,
    }));
    return {
      kind: 'BASE_CERTIFICATE',
      room,
      start,
      epoch,
      grant,
      tip,
      signatures,
    };
  }

  // --- Output, always derived from the state that was read back --------------------------------------

  private async collect(): Promise<void> {
    const { state } = this;
    const { seat } = this.options;
    const isHub = seat === this.hub;
    const recovering = state.phase === 'recovering';
    const intents = signingIntents(state);
    const { length } = state.epochs;
    // Rows of the new epoch may have come before its GRANT. Then they are lost.
    if (length > this.opened && this.isBehind && this.links.has(this.hub)) {
      this.links.get(this.hub)!.sent.clear();
      this.sync(this.hub);
    }
    this.opened = length;
    for (const [peer, { sent }] of this.links) {
      const once = async (key: string, make: () => Promise<void> | void) => {
        if (sent.has(key)) return;
        await make();
        sent.add(key);
      };
      const { headProof } = state;
      if (headProof && (isHub || recovering))
        await once(proofKey(headProof), () =>
          this.post(peer, encodeWire(headProof)),
        );
      if (isHub || recovering)
        for (const { checked, tip, signed, action } of state.seen)
          if (
            checked &&
            !state.votes.some(
              ({ body }) => body.seat === peer && body.tip.hash === tip.hash,
            )
          )
            await once('entry ' + tip.hash, () =>
              this.propose(peer, signed, action, tip.hash),
            );
      if (isHub || peer !== this.hub) continue;
      for (const body of intents)
        if (body.kind === 'VOTE' || body.kind === 'BASE')
          await once(`${body.kind} ${body.epoch} ${body.tip.hash}`, async () =>
            this.post(peer, encodeWire(await this.sign(body))),
          );
      const action = this.ownAction();
      if (action)
        await once(`action ${action.epoch} ${action.revision}`, async () =>
          this.post(peer, encodeWire(await this.sign(action))),
        );
    }
    await this.reportEvidence(intents, isHub);
  }

  /** The room service learns START, consents and openings, and nothing about moves. */
  private async reportEvidence(
    intents: ReturnType<typeof signingIntents>,
    isHub: boolean,
  ): Promise<void> {
    const { view, online } = this.presence;
    if (!view || !online || view.match.id !== this.options.trust.match) return;
    const once = async (key: string, make: () => Item | Promise<Item>) => {
      if (this.reported.has(key)) return;
      const wire = await make();
      if (this.signed) await this.guard();
      if (this.options.peers.report(wire)) this.reported.add(key);
    };
    if (isHub && view.match.start === null)
      return once('start', () => this.options.certificate);
    for (const body of intents)
      if (body.kind === 'CONSENT')
        await once('consent ' + body.epoch, async () =>
          encodeWire(await this.sign(body)),
        );
    const { openingProof } = this.state;
    const { epoch } = view.match;
    // Any member can prove the opening, for example if the hub is gone again.
    const hubOnline = view.seats.some(
      (item) => item.seat === this.hub && item.online,
    );
    if (
      openingProof &&
      epoch?.open === false &&
      epoch.number === openingProof.epoch &&
      (isHub || !hubOnline)
    )
      await once('opening ' + epoch.number, () => encodeWire(openingProof));
  }

  /** After the lock is released and the writes are complete. */
  private deliver(): void {
    const batch = this.outbox;
    this.outbox = new Map();
    if (batch.size > 0 && !this.over) this.options.peers.send(batch);
  }

  // --- Absence ---------------------------------------------------------------------------------------

  private local(roomTime: number): number {
    return roomTime - this.offset;
  }
  private offset = 0;
  private clocked: RoomView | null = null;

  /** Turns presence into events of the machine. */
  private async appear(): Promise<void> {
    const { view, online } = this.presence;
    const { clock, seat: me } = this.options;
    const match =
      view?.match.id === this.options.trust.match ? view.match : null;
    if (view && view !== this.clocked) {
      this.clocked = view;
      this.offset = view.now - clock.now();
    }
    if (this.state.result || this.state.endReason) return;
    if (match?.ended) {
      await this.step({ kind: 'stop', reason: 'timeout' });
      return;
    }
    const { members } = current(this.state);
    const removal = match?.removal ?? null;
    if (removal && members.includes(removal.seat))
      await this.step({ kind: 'removal-window', seat: removal.seat });
    for (const seat of members) {
      if (seat === me) continue;
      const reported = online && match?.away.some((item) => item.seat === seat);
      // The hub sees everybody, a guest only the hub.
      const unlinked =
        (me === this.hub || seat === this.hub) && !this.links.has(seat);
      if (reported || unlinked) {
        await this.step({ kind: 'pause', absent: seat });
      } else await this.step({ kind: 'reconnect', seat });
    }
  }

  /** Seats that owe this one something, or null if it waits for a player or for nothing. */
  private debtors(): readonly number[] | null {
    const { state, problem, hub } = this;
    if (
      state.endReason ||
      problem === 'store-lost' ||
      problem === 'game-failed'
    )
      return null;
    const linked = [...this.links.keys()];
    const isHub = this.options.seat === hub;
    const peers = isHub ? linked : linked.filter((seat) => seat === hub);
    if (problem === 'storage') return peers;
    if (state.result || peers.length === 0) return null;
    if (this.isBehind || state.phase === 'recovering') return peers;
    if (state.phase !== 'playing') return null;
    const { localVote, votes } = state;
    if (!localVote) return this.ownAction() ? peers : null;
    return peers.filter(
      (seat) =>
        !isHub ||
        !votes.some(
          ({ body }) =>
            body.seat === seat && body.tip.hash === localVote.tip.hash,
        ),
    );
  }

  /** See `STALL`. One timer of this page, and never while a player thinks. */
  private wait(): void {
    const { stall, state, action, problem } = this;
    const key = [
      problem === 'storage',
      state.epochs.length,
      state.phase,
      state.head.revision,
      state.localVote?.tip.hash,
      action?.revision,
      state.votes.length,
    ].join(' ');
    const isOwed = !this.over && this.debtors() !== null;
    if (key !== stall.key || !isOwed) {
      stall.cancel();
      stall.armed = false;
    }
    if (key !== stall.key) stall.tries = 0;
    stall.key = key;
    if (!isOwed || stall.armed || stall.tries >= STALL.tries) return;
    stall.armed = true;
    stall.cancel = this.options.clock.after(STALL.ms * 2 ** stall.tries, () => {
      stall.armed = false;
      stall.tries++;
      void this.ask(this.debtors() ?? []);
    });
  }

  /** One timer for the next limit. It first asks the room, then decides alone. */
  private watch(): void {
    this.wait();
    const due = this.over ? null : this.deadline;
    if (due === null || this.timer?.due !== due) {
      this.timer?.cancel();
      this.timer = null;
    }
    if (due === null || this.timer) return;
    const { clock } = this.options;
    const wait = (ms: number, work: () => void) => {
      this.timer = { due, cancel: clock.after(Math.max(0, ms), work) };
    };
    wait(due - clock.now(), () => {
      this.options.peers.ask();
      wait(VERDICT_MS, () => {
        this.timer = null;
        void this.run(async () => {
          const limit = this.deadline;
          if (limit !== null && limit <= clock.now())
            await this.step({ kind: 'stop', reason: 'timeout' });
        });
      });
    });
  }
}

/** Another tab has the match now. */
class Overtaken extends Error {}

class MatchError extends Error {
  constructor(readonly problem: MatchProblem) {
    super('Match stopped: ' + problem);
  }
}

const wireStart = new TextEncoder().encode('{"payload":');
const isWire = (item: Item): boolean =>
  wireStart.every((byte, index) => item[index] === byte);

export function readNote(item: Item): Record<string, Json> | null {
  if (isWire(item)) return null;
  try {
    const value: unknown = JSON.parse(decoder.decode(item));
    return value !== null && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, Json>)
      : null;
  } catch {
    return null;
  }
}

function voteCertificate(
  state: EpochState,
): Message<'VOTE_CERTIFICATE'> | null {
  const { room, start, seen, votes } = state;
  const { members, number: epoch } = current(state);
  for (const { tip } of seen) {
    const signatures = members.flatMap((seat) => {
      const vote = votes.find(
        ({ body }) => body.seat === seat && body.tip.hash === tip.hash,
      );
      return vote ? [{ seat, sig: vote.sig }] : [];
    });
    if (signatures.length === members.length)
      return { kind: 'VOTE_CERTIFICATE', room, start, epoch, tip, signatures };
  }
  return null;
}
