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
import type { Item } from './packet';
import type { MatchStore, PendingAction, Secret } from './store';

/** ADR-0003. The room service keeps the same limits. These also hold when it cannot be reached. */
export const ABSENCE_MS = 120_000;
export const AGREEMENT_MS = 30_000;
/** Time for the room's own decision to arrive before this seat ends the match alone. */
const VERDICT_MS = 5_000;
/** After a failed write. Whatever came with it is lost here, so all seats are asked again. */
const REWRITE = { ms: 1_000, tries: 3 };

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
  /** The browser could not write. Nothing was signed. `retry` tries again. */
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

const note = (value: Json): Item => canonicalBytes(value);
const decoder = new TextDecoder();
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
  private failures = 0;
  private cancelRewrite = () => {};
  /** Linked seats with the messages they already got over this link. */
  private readonly links = new Map<number, Set<string>>();
  private outbox = new Map<number, Item[]>();
  private readonly inbox = new Map<number, Signed<Body<'ACTION'>>>();
  private readonly bases = new Map<string, Map<number, string>>();
  /** GRANT and BASE certificates. They may come before this seat is ready for them. */
  private readonly evidence: { readonly epoch: number; readonly wire: Item }[] =
    [];
  private readonly reported = new Set<string>();
  private presence: Presence = { view: null, online: false };
  private agreed: number | null = null;
  private readonly awaySince = new Map<number, number>();
  private recoverySince: number | null = null;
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
      record,
      action: null,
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
      return (this.recoverySince ?? 0) + ABSENCE_MS;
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
      : (this.awaySince.get(seat) ?? this.options.clock.now());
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
    return this.run(async () => {
      this.agreed = seat;
    });
  }

  items(from: number, items: readonly Item[]): Promise<unknown> {
    return this.run(async () => {
      for (let index = 0; index < items.length; index++) {
        const next = items[index + 1];
        const detail = next ? readNote(next)?.['detail'] : undefined;
        await this.receive(from, items[index]!, detail);
        await this.settle();
      }
    });
  }

  /** GRANT and BASE certificate from the room service. */
  proof(wire: Item): Promise<unknown> {
    return this.run(async () => {
      const message = parseWire(wire)?.payload;
      if (!message || !('kind' in message)) return;
      if (message.kind === 'EPOCH_GRANT')
        this.evidence.push({ epoch: message.grant.body.epoch, wire });
      if (message.kind === 'BASE_CERTIFICATE')
        this.evidence.push({ epoch: message.epoch, wire });
    });
  }

  /** A link is new, or came back: whatever was sent before may be lost. */
  linked(seat: number): Promise<unknown> {
    return this.run(async () => {
      this.links.set(seat, new Set());
      this.sync(seat);
    });
  }

  unlinked(seat: number): Promise<unknown> {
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
    return this.run(async () => {
      for (const [seat, sent] of this.links) {
        sent.clear();
        this.sync(seat);
      }
      return true;
    }).then((done) => {
      if (done === null || this.problem !== 'storage') return;
      this.problem = null;
      this.failures = 0;
      this.options.peers.changed();
    });
  }

  close(): void {
    this.over = true;
    this.cancelRewrite();
    this.timer?.cancel();
    this.timer = null;
  }

  // --- One step at a time ----------------------------------------------------------------------

  /** Serial in this tab by the chain, and across tabs by the lock. */
  private run<T>(work: () => Promise<T>): Promise<T | null> {
    const next = this.work.then(async () => {
      if (this.over || this.problem === 'store-lost') return null;
      try {
        const result = await this.options.locks.request(
          'masa-match:' + this.start,
          async () => {
            await this.read();
            const result = await work();
            await this.appear();
            await this.settle();
            await this.collect();
            return result;
          },
        );
        return result;
      } catch (error) {
        this.problem = error instanceof MatchError ? error.problem : 'storage';
        if (this.problem === 'storage' && this.failures++ < REWRITE.tries) {
          this.cancelRewrite();
          this.cancelRewrite = this.options.clock.after(
            REWRITE.ms,
            () => void this.retry(),
          );
        }
        return null;
      } finally {
        this.deliver();
        this.watch();
        if (!this.over) this.options.peers.changed();
      }
    });
    this.work = next;
    return next;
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
    this.action = saved.action;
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
    const change = { record, append, secret, action };
    const saved = await this.options.store.save(
      this.start,
      this.version,
      change,
    );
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

  private sign<B extends Body>(body: B): Promise<Signed<B>> {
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

  private async receive(
    from: number,
    wire: Item,
    detail: Json | undefined,
  ): Promise<void> {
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
        const key = `${body.grant} ${body.tip.hash}`;
        const signatures = this.bases.get(key) ?? new Map<number, string>();
        this.bases.set(key, signatures.set(body.seat, sig));
        return;
      }
    } else if (message.kind === 'SYNC') return this.answer(from, message.tip);
    else if (message.kind === 'PROPOSAL')
      return this.proposed(wire, message, packet.id, detail);
    await this.step({ kind: 'receive', packet });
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
  private answer(from: number, tip: Tip): void {
    const sent = this.links.get(from);
    if (!sent) return;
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
    this.post(seat, encodeWire({ kind: 'PROPOSAL', entry, action }));
    this.post(seat, note({ detail: this.options.game.detail(secret, seat) }));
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
    const others = this.bases.get(`${grant} ${tip.hash}`);
    const { members } = recovery.message.grant.body;
    if (!members.every((seat) => seat === localBase.seat || others?.has(seat)))
      return null;
    const own = await this.sign(localBase);
    const signatures = members.map((seat) => ({
      seat,
      sig: seat === localBase.seat ? own.sig : others!.get(seat)!,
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
    for (const [peer, sent] of this.links) {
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
      if (this.options.peers.report(await make())) this.reported.add(key);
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
        if (!this.awaySince.has(seat)) this.awaySince.set(seat, clock.now());
        await this.step({ kind: 'pause', absent: seat });
      } else {
        this.awaySince.delete(seat);
        await this.step({ kind: 'reconnect', seat });
      }
    }
  }

  /** One timer for the next limit. It first asks the room, then decides alone. */
  private watch(): void {
    if (this.state.phase !== 'recovering') this.recoverySince = null;
    else this.recoverySince ??= this.options.clock.now();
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
