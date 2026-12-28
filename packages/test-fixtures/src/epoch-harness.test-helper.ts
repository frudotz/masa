import { bytesToHex, canonicalBytes } from '@masa/game-engine';
import {
  asVerifiedStart,
  authenticate,
  bodyHash,
  consentsHash,
  encodeWire,
  prepareAuthorityEntry,
  restoreEpoch,
  signBody,
  signingIntents,
  startEpoch,
  startHash,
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
  Verified,
  VerifiedStart,
  WireMessage,
} from '@masa/protocol';
import { sha256 } from './test-support.test-helper';

/** Deterministic stand-in for P-256: keyed digests. Fast enough for thousands of runs. */
const keyOf = (seat: number) =>
  '04' + (seat + 1).toString(16).padStart(128, '0');
const roomKey = keyOf(99);
async function mac(key: string, bytes: Uint8Array): Promise<Uint8Array> {
  const digest = await sha256(canonicalBytes([key, bytesToHex(bytes)]));
  return Uint8Array.from([...digest, ...digest]);
}
export const portFor = (key: string): SignaturePort => ({
  sha256,
  sign: (bytes) => mac(key, bytes),
  verify: async (signer, signature, bytes) =>
    bytesToHex(signature) === bytesToHex(await mac(signer, bytes)),
});
export const roomPort = portFor(roomKey);
export const seatPort = (seat: number) => portFor(keyOf(seat));

export async function match(
  size: number,
  information: 'open' | 'hidden' = 'open',
): Promise<{ trust: RoomTrust; start: VerifiedStart }> {
  const room = 'room';
  const seats = Array.from({ length: size }, (_, seat) => seat);
  const roster = await signBody(roomPort, {
    kind: 'ROSTER',
    room,
    members: seats.map((seat) => ({
      seat,
      sessionGeneration: 1,
      signingKey: keyOf(seat),
      connectionGeneration: 1,
      relayKey: null,
    })),
  });
  const body: Message<'START_CERTIFICATE'>['start'] = {
    kind: 'START',
    room,
    match: 'match',
    roster: await bodyHash(sha256, roster.body),
    game: 'toy-race',
    rules: 1,
    settings: {},
    information,
    authority: 0,
  };
  const id = await startHash(sha256, body);
  const signatures = await Promise.all(
    seats.map(async (seat) => ({
      seat,
      sig: (
        await signBody(seatPort(seat), {
          kind: 'START_VOTE',
          room,
          start: id,
          seat,
        })
      ).sig,
    })),
  );
  const verified = await authenticate(
    encodeWire({ kind: 'START_CERTIFICATE', start: body, roster, signatures }),
    roomPort,
    { room, roomKey, match: 'match' },
  );
  const start = verified && asVerifiedStart(verified);
  if (!start) throw new Error('Fixture START must verify');
  return { trust: { room, roomKey, match: 'match', start }, start };
}

/** Harness faults that break a rule the reducer relies on. The invariants must notice each. */
export type Fault = 'none' | 'lost-vote' | 'no-freeze' | 'forget-base';

type Known = { tip: Tip; previous: string; message: Signed<Body<'ENTRY'>> };
type Opening = Message<'BASE_CERTIFICATE'>;

/**
 * Omniscient model of one match. Every signed object stays in a pool, and the caller delivers any of
 * them to any seat at any time. That covers loss, duplication, reordering and late certificates.
 */
export class Model {
  readonly states: EpochState[];
  readonly entries = new Map<string, Known>();
  readonly votes = new Map<string, Map<number, string>>();
  readonly proposals: { message: Message<'PROPOSAL'>; honest: boolean }[] = [];
  readonly consents: Signed<Body<'CONSENT'>>[] = [];
  readonly grants: Message<'EPOCH_GRANT'>[] = [];
  readonly bases: Signed<Body<'BASE'>>[] = [];
  readonly openings: Opening[] = [];
  readonly committed = new Map<
    string,
    { readonly chain: readonly string[]; readonly epoch: number }
  >();
  readonly signed = new Map<string, string>();
  /** Epochs a seat left, with the tip its consent named. */
  readonly frozen = new Map<string, string>();
  readonly logs: CommittedEntry[][];
  private counter = 0;

  constructor(
    readonly trust: RoomTrust,
    readonly start: VerifiedStart,
    readonly size: number,
    readonly bad: number | null,
    readonly fault: Fault,
    /** Off only to show that J3 and J4 notice a broken rule without help from J2. */
    readonly checkSlots = true,
  ) {
    this.logs = Array.from({ length: size }, () => []);
    this.states = Array.from({ length: size }, (_, seat) =>
      startEpoch(start, seat),
    );
  }

  honest(): number[] {
    return this.states.flatMap((_, seat) => (seat === this.bad ? [] : [seat]));
  }

  private verify(message: WireMessage): Promise<Verified | null> {
    return authenticate(encodeWire(message), roomPort, this.trust);
  }

  /** One seat handles one event. A crash happens before the store or between store and signature. */
  async handle(
    seat: number,
    event: EpochEvent,
    crash: 'none' | 'before-store' | 'before-sign' = 'none',
  ): Promise<void> {
    const before = this.states[seat]!;
    const effect = transitionEpoch(before, event);
    if (effect.kind === 'store') {
      if (crash === 'before-store') return;
      // Reload after every step, from nothing but the stored record and log.
      const log = this.logs[seat]!;
      log.push(...(JSON.parse(JSON.stringify(effect.append)) as typeof log));
      this.states[seat] = restoreEpoch(
        JSON.parse(JSON.stringify(effect.record)) as typeof effect.record,
        log,
      );
      this.check();
    }
    if (crash === 'before-sign') return;
    await this.flush(seat);
    const state = this.states[seat]!;
    if (this.fault === 'lost-vote' && state.localVote && this.counter % 3 === 0)
      this.states[seat] = { ...state, localVote: null, seen: before.seen };
    if (this.fault === 'no-freeze' && state.consent && !state.recovery)
      this.states[seat] = {
        ...state,
        consent: null,
        phase: 'playing',
        absent: [],
        removable: null,
      };
    if (this.fault === 'forget-base' && state.localBase)
      this.states[seat] = {
        ...state,
        localBase: null,
        head: state.history.at(-2)?.tip ?? { revision: 0, hash: state.start },
        history: state.history.slice(0, -1),
      };
  }

  /** Releases what the last durable state allows, also after a restart. */
  async flush(seat: number): Promise<void> {
    for (const body of signingIntents(this.states[seat]!)) {
      await this.record(seat, body);
      await this.publish(seat, body, true);
    }
  }

  /** J2: an honest seat signs one value per slot, and nothing in an epoch it left. */
  private async record(seat: number, body: Body): Promise<void> {
    if (!this.checkSlots || !('epoch' in body)) return;
    const revision =
      body.kind === 'ENTRY'
        ? body.revision
        : body.kind === 'VOTE'
          ? body.tip.revision
          : 0;
    const slot = [seat, body.kind, body.epoch, revision].join('/');
    const content = JSON.stringify(body);
    const old = this.signed.get(slot);
    if (old !== undefined && old !== content)
      throw new Error('J2 two signatures: ' + slot);
    this.signed.set(slot, content);
    const epoch = seat + '/' + body.epoch;
    if (body.kind === 'CONSENT') this.frozen.set(epoch, body.tip.hash);
    const left = this.frozen.get(epoch);
    // One exception: the stored draft that the consent itself names as its tip.
    if (
      left !== undefined &&
      (body.kind === 'VOTE' ||
        (body.kind === 'ENTRY' && (await bodyHash(sha256, body)) !== left))
    )
      throw new Error('J2 signed after consent');
  }

  async publish(seat: number, body: Body, honest: boolean): Promise<void> {
    const signed = await signBody(seatPort(seat), body);
    const isNew = <B extends Body>(list: Signed<B>[], item: Signed<B>) =>
      !list.some(({ sig }) => sig === item.sig);
    switch (body.kind) {
      case 'ENTRY': {
        const id = await bodyHash(sha256, body);
        if (this.entries.has(id)) return;
        this.entries.set(id, {
          tip: { revision: body.revision, hash: id },
          previous: body.previous,
          message: { body, sig: signed.sig },
        });
        this.proposals.push({
          message: {
            kind: 'PROPOSAL',
            entry: { body, sig: signed.sig },
            action: null,
          },
          honest,
        });
        return;
      }
      case 'VOTE': {
        const key = body.epoch + '/' + body.tip.revision + '/' + body.tip.hash;
        const seats = this.votes.get(key) ?? new Map<number, string>();
        seats.set(seat, signed.sig);
        this.votes.set(key, seats);
        this.commits(body.epoch, body.tip, seats);
        return;
      }
      case 'CONSENT': {
        const item = { body, sig: signed.sig };
        if (isNew(this.consents, item)) this.consents.push(item);
        return;
      }
      case 'BASE': {
        const item = { body, sig: signed.sig };
        if (isNew(this.bases, item)) this.bases.push(item);
        await this.opens(body);
        return;
      }
      default:
        throw new Error('Unexpected signed body');
    }
  }

  members(epoch: number): readonly number[] {
    return epoch === 1
      ? Array.from({ length: this.size }, (_, seat) => seat)
      : (this.grants.find(({ grant }) => grant.body.epoch === epoch)?.grant.body
          .members ?? []);
  }

  /** The chain of entry hashes behind a tip. */
  chain(hash: string): readonly string[] {
    const chain: string[] = [];
    for (
      let at = this.entries.get(hash);
      at;
      at = this.entries.get(at.previous)
    )
      chain.unshift(at.tip.hash);
    return chain;
  }

  private commits(epoch: number, tip: Tip, seats: Map<number, string>): void {
    // The deviating seat could sign at any time, so its missing vote is assumed.
    const members = this.members(epoch);
    const complete =
      members.length > 0 &&
      members.every((seat) => seat === this.bad || seats.has(seat));
    if (complete) this.final(this.chain(tip.hash), epoch);
  }

  /** J3: all logs that could ever be proven are prefixes of each other. J4: bases keep them. */
  private final(chain: readonly string[], epoch: number): void {
    for (const { chain: other } of this.committed.values()) {
      const length = Math.min(other.length, chain.length);
      if (chain.slice(0, length).join() !== other.slice(0, length).join())
        throw new Error('J3 two committed histories');
    }
    for (const opening of this.openings) {
      const base = this.chain(opening.tip.hash);
      if (opening.epoch > epoch && chain.length > base.length)
        throw new Error('J4 late commit outside a later base');
    }
    const key = chain.at(-1) ?? '';
    const first = this.committed.get(key)?.epoch ?? epoch;
    this.committed.set(key, { chain, epoch: Math.min(first, epoch) });
  }

  private async opens(body: Body<'BASE'>): Promise<void> {
    const members = this.members(body.epoch);
    const same = this.bases.filter(
      (item) =>
        item.body.grant === body.grant &&
        item.body.tip.hash === body.tip.hash &&
        item.body.tip.revision === body.tip.revision,
    );
    const signatures = members.flatMap((seat) => {
      const found = same.find((item) => item.body.seat === seat);
      return found ? [{ seat, sig: found.sig }] : [];
    });
    if (signatures.length !== members.length) return;
    const existing = this.openings.find(({ epoch }) => epoch === body.epoch);
    if (existing) {
      if (existing.tip.hash !== body.tip.hash)
        throw new Error('J1 two bases for one epoch');
      return;
    }
    const base = this.chain(body.tip.hash);
    // The service may learn this opening late, when the new epoch already has moves of its own.
    for (const { chain: log, epoch } of this.committed.values())
      if (epoch >= body.epoch) continue;
      else if (log.length > base.length || log.some((id, i) => id !== base[i]))
        throw new Error('J4 committed move lost by the change');
    this.openings.push({
      kind: 'BASE_CERTIFICATE',
      room: body.room,
      start: body.start,
      epoch: body.epoch,
      grant: body.grant,
      tip: body.tip,
      signatures,
    });
    this.final(base, body.epoch);
  }

  voteCertificates(): Message<'VOTE_CERTIFICATE'>[] {
    return [...this.votes].flatMap(([key, seats]) => {
      const [epoch, revision, hash] = key.split('/') as [
        string,
        string,
        string,
      ];
      const members = this.members(Number(epoch));
      if (!members.length || !members.every((seat) => seats.has(seat)))
        return [];
      return [
        {
          kind: 'VOTE_CERTIFICATE' as const,
          room: this.trust.room,
          start: this.start.id,
          epoch: Number(epoch),
          tip: { revision: Number(revision), hash },
          signatures: members.map((seat) => ({ seat, sig: seats.get(seat)! })),
        },
      ];
    });
  }

  proven(tip: Tip): boolean {
    return (
      tip.revision === 0 ||
      [...this.openings, ...this.voteCertificates()].some(
        (item) => item.tip.hash === tip.hash,
      )
    );
  }

  /** The room service issues at most one GRANT per epoch, and only on a proven previous epoch. */
  async grant(): Promise<void> {
    const epoch = this.openings.length + 1;
    if (this.grants.length >= epoch) return;
    const members = this.members(epoch);
    if (members.length < 3) return;
    for (const removed of members) {
      const rest = members.filter((seat) => seat !== removed);
      const consents = rest.flatMap((seat) => {
        const found = this.consents.find(
          ({ body }) =>
            body.epoch === epoch &&
            body.seat === seat &&
            body.removed === removed,
        );
        return found ? [found] : [];
      });
      if (consents.length !== rest.length) continue;
      const certificate: Message<'CONSENT_CERTIFICATE'> = {
        kind: 'CONSENT_CERTIFICATE',
        consents,
      };
      const before =
        epoch === 1
          ? this.start.message.start.authority
          : this.authority(epoch);
      const opening = this.openings.at(-1);
      const opened = opening && (await this.verify(opening))?.opening;
      const grant = await signBody(roomPort, {
        kind: 'GRANT',
        room: this.trust.room,
        start: this.start.id,
        epoch: epoch + 1,
        removed,
        members: rest,
        authority: rest.includes(before) ? before : rest[0]!,
        consents: await consentsHash(sha256, certificate),
        previousOpening: opened ?? this.start.id,
      });
      this.grants.push({ kind: 'EPOCH_GRANT', grant, certificate });
      return;
    }
  }

  authority(epoch: number): number {
    return epoch === 1
      ? this.start.message.start.authority
      : this.grants.find(({ grant }) => grant.body.epoch === epoch)!.grant.body
          .authority;
  }

  body(
    tip: Tip,
    epoch: number,
    seat: number,
    winner: number | null,
  ): Body<'ENTRY'> {
    return {
      kind: 'ENTRY',
      room: this.trust.room,
      start: this.start.id,
      epoch,
      revision: tip.revision + 1,
      previous: tip.hash,
      seat,
      at: ++this.counter,
      actor: null,
      input: null,
      event: this.start.id,
      result: winner === null ? null : { winners: [winner] },
    };
  }

  async offer(
    seat: number,
    winner: number | null,
    crash: 'none' | 'before-store' | 'before-sign',
  ): Promise<void> {
    const state = this.states[seat]!;
    const body = this.body(
      state.head,
      state.epochs.at(-1)!.number,
      seat,
      winner,
    );
    const draft = await prepareAuthorityEntry(sha256, body);
    await this.handle(seat, { kind: 'offer', draft }, crash);
  }

  async deliver(
    seat: number,
    message: WireMessage,
    crash: 'none' | 'before-store' | 'before-sign' = 'none',
  ): Promise<void> {
    const packet = await this.verify(message);
    if (!packet) throw new Error('Pool messages must authenticate');
    await this.handle(
      seat,
      { kind: 'receive', packet, gameChecked: true },
      crash,
    );
  }

  /** J1, J3, J6 and J7 over the durable states of honest seats. */
  check(): void {
    const honest = this.honest().map((seat) => this.states[seat]!);
    let longest: readonly string[] = [];
    let result: string | null = null;
    const epochs = new Map<number, string>();
    for (const state of honest) {
      const log = state.history.map(({ tip }) => tip.hash);
      const length = Math.min(log.length, longest.length);
      if (log.slice(0, length).join() !== longest.slice(0, length).join())
        throw new Error('J3 honest logs diverge');
      if (log.length > longest.length) longest = log;
      const proof = state.headProof?.tip ?? { hash: state.start };
      if (proof.hash !== state.head.hash)
        throw new Error('H4 head without its proof');
      if (state.head.revision !== log.length)
        throw new Error('J3 head does not match the log');
      state.epochs.forEach((epoch, index) => {
        const text = JSON.stringify([
          epoch.authority,
          epoch.base,
          epoch.opening,
        ]);
        if (
          epoch.number !== index + 1 ||
          (epochs.get(epoch.number) ?? text) !== text
        )
          throw new Error('J1 epoch');
        epochs.set(epoch.number, text);
      });
      if (
        state.information === 'hidden' &&
        state.epochs.some(
          (epoch) => epoch.authority !== this.start.message.start.authority,
        )
      )
        throw new Error('J6 dealer changed');
      const last = state.history.at(-1)?.signed.body.result ?? null;
      if (JSON.stringify(last) !== JSON.stringify(state.result))
        throw new Error('J7 result outside the committed log');
      if (state.result) {
        const text = JSON.stringify(state.result);
        if ((result ?? text) !== text) throw new Error('J7 two results');
        result = text;
      }
    }
  }
}

/** Signs as one seat and passes the real authentication step. */
export async function verifiedFrom(
  trust: RoomTrust,
  seat: number,
  body: Body,
): Promise<Verified> {
  const signed = await signBody(seatPort(seat), body);
  const packet = await authenticate(encodeWire(signed), roomPort, trust);
  if (!packet) throw new Error('Fixture body must authenticate');
  return packet;
}
