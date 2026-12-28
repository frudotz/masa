import { copyJson } from '@masa/game-engine';
import type { Sha256 } from '@masa/game-engine';
import type { Body, Message, Signed, Tip } from './schema';
import { bodyHash, isVerified } from './signatures';
import type { Verified, VerifiedStart } from './signatures';

type Epoch = {
  readonly number: number;
  readonly members: readonly number[];
  readonly authority: number;
  readonly base: Tip;
  readonly opening: string;
  readonly grant: string | null;
};
type Entry = {
  readonly tip: Tip;
  readonly signed: Signed<Body<'ENTRY'>>;
  /** Kept so that a proposal can be sent again after a reload. */
  readonly action: Signed<Body<'ACTION'>> | null;
  readonly checked: boolean;
};
type HeadProof = Message<'VOTE_CERTIFICATE'> | Message<'BASE_CERTIFICATE'>;
/** A log row proves itself, so a removed seat or spectator can catch up move by move. */
export type CommittedEntry = Entry & { readonly proof: HeadProof };
type Vote = Signed<Body<'VOTE'>>;
type Grant = { readonly id: string; readonly message: Message<'EPOCH_GRANT'> };
type LocalVote = {
  readonly tip: Tip;
  readonly body: Body<'ENTRY'>;
  /** With `body`, all an authority needs to send its PROPOSAL again after a reload. */
  readonly action: Signed<Body<'ACTION'>> | null;
  readonly authorityDraft: boolean;
};
type EndReason = 'clash' | 'conflicting-grant' | 'timeout' | 'store-lost';
type Phase = 'playing' | 'paused' | 'recovering' | 'removed' | 'ended';

export type EpochState = {
  readonly room: string;
  readonly start: string;
  readonly seat: number | null;
  readonly information: 'open' | 'hidden';
  readonly epochs: readonly Epoch[];
  readonly phase: Phase;
  /** Seats that are away, including the one that is being removed. */
  readonly absent: readonly number[];
  /** The seat whose way back the room service has closed for good. */
  readonly removable: number | null;
  /** The applied committed history, including entries committed by a signed recovery base. */
  readonly history: readonly CommittedEntry[];
  readonly head: Tip;
  /** Proof of `head`, stored with the commit. Send it to a seat that lags. Null at START. */
  readonly headProof: HeadProof | null;
  /** Proof that the current epoch opened. The room service needs it before the next removal. */
  readonly openingProof: Message<'BASE_CERTIFICATE'> | null;
  readonly seen: readonly Entry[];
  readonly votes: readonly Vote[];
  readonly localVote: LocalVote | null;
  readonly consent: Body<'CONSENT'> | null;
  readonly recovery: Grant | null;
  readonly localBase: Body<'BASE'> | null;
  readonly result: Body<'ENTRY'>['result'];
  readonly endReason: EndReason | null;
  /** Evidence. The match goes on if its signer is no longer a member. */
  readonly clash:
    readonly [Signed<Body<'ENTRY'>>, Signed<Body<'ENTRY'>>] | null;
};

declare const draftBrand: unique symbol;
const drafts = new WeakSet<object>();
type AuthorityDraft = {
  readonly [draftBrand]: true;
  readonly body: Body<'ENTRY'>;
  readonly action: Signed<Body<'ACTION'>> | null;
  readonly tip: Tip;
};

/**
 * Build a draft from a locally validated game entry before requesting its durable write.
 * Store the private engine entry, its salt and its facts in the same transaction as the draft.
 * After signing, the authority must also `receive` its own PROPOSAL with `gameChecked`,
 * because a certificate commits only entries this seat has seen and checked.
 */
export async function prepareAuthorityEntry(
  sha256: Sha256,
  input: Body<'ENTRY'>,
  action: Signed<Body<'ACTION'>> | null = null,
): Promise<AuthorityDraft> {
  const body = copyJson(input);
  const signed = action && copyJson(action);
  if (
    signed
      ? body.actor !== signed.body.seat ||
        body.input !== (await bodyHash(sha256, signed.body))
      : body.actor !== null || body.input !== null
  )
    throw new TypeError('An entry names exactly the action it carries');
  const draft = Object.freeze({
    body,
    action: signed,
    tip: Object.freeze({
      revision: body.revision,
      hash: await bodyHash(sha256, body),
    }),
  }) as AuthorityDraft;
  drafts.add(draft);
  return draft;
}

export function startEpoch(
  start: VerifiedStart,
  seat: number | null,
): EpochState {
  if (!isVerified(start)) throw new TypeError('Expected a verified START');
  const { message, id } = start;
  const members = message.roster.body.members.map(({ seat }) => seat);
  if (seat !== null && !members.includes(seat))
    throw new TypeError('Seat not in START roster');
  const base = { revision: 0, hash: id };
  return copyJson({
    room: message.start.room,
    start: id,
    seat,
    information: message.start.information,
    epochs: [
      {
        number: 1,
        members,
        authority: message.start.authority,
        base,
        opening: id,
        grant: null,
      },
    ],
    phase: 'playing',
    absent: [],
    removable: null,
    history: [],
    head: base,
    headProof: null,
    openingProof: null,
    seen: [],
    votes: [],
    localVote: null,
    consent: null,
    recovery: null,
    localBase: null,
    result: null,
    endReason: null,
    clash: null,
  } satisfies EpochState);
}

export type EpochEvent =
  | {
      readonly kind: 'receive';
      readonly packet: Verified;
      readonly gameChecked?: boolean;
    }
  | {
      readonly kind: 'clash-evidence';
      readonly first: Verified;
      readonly second: Verified;
    }
  | { readonly kind: 'offer'; readonly draft: AuthorityDraft }
  | { readonly kind: 'pause'; readonly absent: number }
  /** Send only after the room service has durably refused this seat's return. */
  | { readonly kind: 'removal-window'; readonly seat: number }
  | { readonly kind: 'reconnect'; readonly seat: number }
  | { readonly kind: 'consent' }
  | { readonly kind: 'choose-base' }
  | { readonly kind: 'stop'; readonly reason: 'timeout' | 'store-lost' };

export type EpochEffect =
  | { readonly kind: 'none' }
  | {
      readonly kind: 'store';
      readonly previous: EpochState;
      readonly state: EpochState;
      /** Fixed-size part, replaced by compare-and-swap. */
      readonly record: EpochRecord;
      /** New rows of the append-only log, written in the same transaction. */
      readonly append: readonly CommittedEntry[];
    };

export type EpochRecord = Omit<EpochState, 'history'>;

/** Rebuilds the state after a reload from the last record and the complete log. */
export function restoreEpoch(
  record: EpochRecord,
  log: readonly CommittedEntry[],
): EpochState {
  if (
    log.length !== record.head.revision ||
    log.some(
      ({ tip, signed }, index) =>
        tip.revision !== index + 1 ||
        signed.body.previous !== (log[index - 1]?.tip.hash ?? record.start),
    ) ||
    (log.at(-1)?.tip.hash ?? record.start) !== record.head.hash
  )
    throw new TypeError('Epoch log does not match its record');
  return copyJson({ ...record, history: log });
}

function current(state: EpochState): Epoch {
  const epoch = state.epochs.at(-1);
  if (!epoch) throw new TypeError('Missing durable START');
  return epoch;
}

function same(left: Tip, right: Tip): boolean {
  return left.revision === right.revision && left.hash === right.hash;
}

function sameSeats(
  expected: readonly number[],
  actual: readonly number[],
): boolean {
  return (
    expected.length === actual.length &&
    expected.every((seat, index) => seat === actual[index])
  );
}

function scope(
  state: EpochState,
  body: { readonly room: string; readonly start: string },
): boolean {
  return body.room === state.room && body.start === state.start;
}

function stop(state: EpochState, reason: EndReason): EpochState {
  return state.endReason
    ? state
    : { ...state, phase: 'ended', endReason: reason };
}

function canVote(state: EpochState, epoch: Epoch): boolean {
  return (
    state.phase === 'playing' &&
    !state.consent &&
    !state.result &&
    state.seat !== null &&
    epoch.members.includes(state.seat)
  );
}

function stage(state: EpochState, entry: LocalVote): EpochState {
  const epoch = current(state);
  if (
    !canVote(state, epoch) ||
    state.localVote ||
    entry.tip.revision !== state.head.revision + 1 ||
    !scope(state, entry.body) ||
    entry.body.epoch !== epoch.number ||
    entry.body.seat !== epoch.authority ||
    entry.body.previous !== state.head.hash
  )
    return state;
  if (
    state.seen.some(
      (observed) =>
        observed.signed.body.epoch === epoch.number &&
        observed.tip.revision === entry.tip.revision &&
        !same(observed.tip, entry.tip),
    )
  )
    return state;
  return { ...state, localVote: entry };
}

type Evidence = NonNullable<EpochState['clash']>;

/**
 * Two entries for one slot. A signer that is out of the match cannot end it any more, and neither
 * can one whose removal this seat has already sealed with its own BASE signature.
 */
function accuse(state: EpochState, clash: Evidence): EpochState {
  const epoch = current(state);
  const { epoch: number, seat } = clash[0].body;
  const out =
    (number !== epoch.number && !epoch.members.includes(seat)) ||
    (state.localBase && state.recovery?.message.grant.body.removed === seat);
  if (out) return state.clash ? state : { ...state, clash };
  return state.endReason === 'clash'
    ? state
    : { ...stop(state, 'clash'), clash };
}

function observe(
  state: EpochState,
  signed: Signed<Body<'ENTRY'>>,
  id: string,
  action: Signed<Body<'ACTION'>> | null,
  checked: boolean,
): EpochState {
  const body = signed.body;
  const epoch = state.epochs.find((item) => item.number === body.epoch);
  if (
    !scope(state, body) ||
    epoch?.authority !== body.seat ||
    body.revision <= epoch.base.revision
  )
    return state;
  const committed = state.history[body.revision - 1];
  const old =
    committed?.signed.body.epoch === body.epoch
      ? committed
      : state.seen.find(
          (entry) =>
            entry.signed.body.epoch === body.epoch &&
            entry.signed.body.revision === body.revision,
        );
  if (old && old.tip.hash !== id) return accuse(state, [old.signed, signed]);
  // A proposal can only advance by one. Out-of-order future proposals are redelivered after sync.
  if (committed || body.revision !== state.head.revision + 1) return state;
  if (old && (old.checked || !checked)) return state;
  const observed = {
    tip: { revision: body.revision, hash: id },
    signed,
    action,
    checked,
  };
  return {
    ...state,
    seen: [...state.seen.filter((entry) => entry !== old), observed],
  };
}

/** `previous` must be this seat's own proven head, so the proposal needs no copy of that proof. */
function proposal(
  state: EpochState,
  message: Message<'PROPOSAL'>,
  id: string,
  checked: boolean,
): EpochState {
  const body = message.entry.body;
  const epoch = current(state);
  const valid =
    checked &&
    body.epoch === epoch.number &&
    body.revision === state.head.revision + 1 &&
    body.previous === state.head.hash &&
    (message.action === null ||
      epoch.members.includes(message.action.body.seat));
  const next = observe(state, message.entry, id, message.action, valid);
  return valid
    ? stage(next, {
        tip: { revision: body.revision, hash: id },
        body,
        action: message.action,
        authorityDraft: false,
      })
    : next;
}

function voted(state: EpochState, signed: Vote): EpochState {
  const body = signed.body;
  const currentEpoch = current(state);
  if (
    !scope(state, body) ||
    body.epoch !== currentEpoch.number ||
    !currentEpoch.members.includes(body.seat) ||
    body.tip.revision !== state.head.revision + 1 ||
    state.votes.some(
      (vote) => vote.body.seat === body.seat && same(vote.body.tip, body.tip),
    ) ||
    !state.seen.some(
      (entry) =>
        entry.signed.body.epoch === body.epoch && same(entry.tip, body.tip),
    )
  )
    return state;
  return { ...state, votes: [...state.votes, signed] };
}

function follow(
  state: EpochState,
  entry: Entry,
  headProof: HeadProof,
): EpochState {
  const body = entry.signed.body;
  if (
    entry.tip.revision !== state.head.revision + 1 ||
    body.previous !== state.head.hash ||
    state.result
  )
    return state;
  return {
    ...state,
    history: [...state.history, { ...entry, proof: headProof }],
    head: entry.tip,
    headProof,
    seen: [],
    result: body.result,
    localVote: null,
    votes: [],
  };
}

function commit(
  state: EpochState,
  certificate: Message<'VOTE_CERTIFICATE'>,
): EpochState {
  const epoch = state.epochs.find((item) => item.number === certificate.epoch);
  if (
    !scope(state, certificate) ||
    !epoch ||
    certificate.tip.revision <= epoch.base.revision ||
    !sameSeats(
      epoch.members,
      certificate.signatures.map(({ seat }) => seat),
    )
  )
    return state;
  const committed = state.history[certificate.tip.revision - 1];
  if (committed)
    return same(committed.tip, certificate.tip) ? state : stop(state, 'clash');
  // A certificate of a closed epoch beyond the later base needs two cheating seats.
  if (epoch !== current(state)) return stop(state, 'clash');
  const entry = state.seen.find(
    (item) =>
      item.checked &&
      item.signed.body.epoch === epoch.number &&
      same(item.tip, certificate.tip),
  );
  return entry ? follow(state, entry, certificate) : state;
}

function grant(
  state: EpochState,
  message: Message<'EPOCH_GRANT'>,
  id: string,
): EpochState {
  const body = message.grant.body;
  if (
    !scope(state, body) ||
    (state.information === 'hidden' &&
      body.authority !== current(state).authority)
  )
    return state;
  // An ended seat only records what the remaining seats prove. It signs nothing.
  if (
    state.phase === 'ended' &&
    state.seat !== null &&
    body.members.includes(state.seat)
  )
    return state;
  const previous = current(state);
  if (
    body.epoch === previous.number &&
    previous.grant &&
    body.previousOpening === state.epochs.at(-2)?.opening
  )
    return previous.grant === id ? state : stop(state, 'conflicting-grant');
  if (
    previous.members.length < 3 ||
    !previous.members.includes(body.removed) ||
    body.epoch !== previous.number + 1 ||
    body.previousOpening !== previous.opening
  )
    return state;
  const members = previous.members.filter((seat) => seat !== body.removed);
  const authority = members.includes(previous.authority)
    ? previous.authority
    : members[0];
  if (
    !sameSeats(members, body.members) ||
    body.authority !== authority ||
    !sameSeats(
      members,
      message.certificate.consents.map(({ body }) => body.seat),
    ) ||
    !message.certificate.consents.every(
      ({ body: consent }) =>
        scope(state, consent) &&
        consent.epoch === previous.number &&
        consent.removed === body.removed,
    )
  )
    return state;
  if (state.recovery)
    return state.recovery.id === id ? state : stop(state, 'conflicting-grant');
  if (state.seat !== null && members.includes(state.seat)) {
    const own = message.certificate.consents.find(
      ({ body }) => body.seat === state.seat,
    )?.body;
    if (
      !state.consent ||
      own?.removed !== state.consent.removed ||
      !same(own.tip, state.consent.tip)
    )
      return stop(state, 'store-lost');
  }
  return {
    ...state,
    phase: state.phase === 'ended' ? 'ended' : 'recovering',
    recovery: { id, message },
    absent: state.absent.includes(body.removed)
      ? state.absent
      : [...state.absent, body.removed],
    removable: body.removed,
  };
}

function committedTip(state: EpochState, revision: number): Tip | undefined {
  return revision === 0
    ? { revision: 0, hash: state.start }
    : state.history[revision - 1]?.tip;
}

function pending(state: EpochState, tip: Tip): Entry | undefined {
  return state.seen.find(
    (entry) =>
      entry.checked &&
      entry.signed.body.epoch === current(state).number &&
      entry.signed.body.previous === state.head.hash &&
      tip.revision === state.head.revision + 1 &&
      same(entry.tip, tip),
  );
}

function chooseBase(state: EpochState): EpochState {
  const recovery = state.recovery;
  if (
    state.phase !== 'recovering' ||
    state.localBase ||
    state.seat === null ||
    !recovery?.message.grant.body.members.includes(state.seat)
  )
    return state;

  let top = state.head;
  for (const { body } of recovery.message.certificate.consents) {
    const tip = body.tip;
    const old = committedTip(state, tip.revision);
    if (old) {
      if (!same(old, tip)) return state;
    } else {
      const entry = pending(state, tip);
      // A durable vote can survive a crash before its first signature. CONSENT itself signs that tip.
      if (!entry) return state;
      top = tip;
    }
  }
  if (state.localVote && state.localVote.tip.revision > top.revision)
    return state;
  return {
    ...state,
    localBase: {
      kind: 'BASE',
      room: state.room,
      start: state.start,
      epoch: recovery.message.grant.body.epoch,
      seat: state.seat,
      grant: recovery.id,
      tip: top,
    },
  };
}

function open(
  state: EpochState,
  certificate: Message<'BASE_CERTIFICATE'>,
  opening: string,
): EpochState {
  const recovery = state.recovery;
  if (
    !recovery ||
    !scope(state, certificate) ||
    certificate.grant !== recovery.id
  )
    return state;
  const body = recovery.message.grant.body;
  if (
    body.epoch !== certificate.epoch ||
    !sameSeats(
      body.members,
      certificate.signatures.map(({ seat }) => seat),
    )
  )
    return state;
  const remained = state.seat !== null && body.members.includes(state.seat);
  if (
    remained &&
    (!state.localBase || !same(state.localBase.tip, certificate.tip))
  )
    return state;
  let next = state;
  if (!same(next.head, certificate.tip)) {
    const entry = pending(next, certificate.tip);
    if (!entry) return state;
    next = follow(next, entry, certificate);
    if (!same(next.head, certificate.tip)) return state;
  }
  const absent = next.absent.filter((seat) => seat !== body.removed);
  // Still record a proven base/result after a local timeout or clash. The ended phase is sticky.
  return {
    ...next,
    epochs: [
      ...next.epochs,
      {
        number: body.epoch,
        members: body.members,
        authority: body.authority,
        base: certificate.tip,
        opening,
        grant: recovery.id,
      },
    ],
    phase:
      next.phase === 'ended'
        ? 'ended'
        : remained || next.seat === null
          ? absent.length > 0
            ? 'paused'
            : 'playing'
          : 'removed',
    headProof: certificate,
    openingProof: certificate,
    seen: [],
    absent,
    removable: null,
    localVote: null,
    consent: null,
    recovery: null,
    localBase: null,
    votes: [],
  };
}

function receive(
  state: EpochState,
  { message, id, opening }: Verified,
  checked: boolean,
): EpochState {
  if ('body' in message) {
    if (message.body.kind === 'ENTRY') {
      const signed = { body: message.body, sig: message.sig };
      // Clash evidence, or an entry without a player. A player's move needs its PROPOSAL.
      return observe(
        state,
        signed,
        id,
        null,
        checked && message.body.actor === null && message.body.input === null,
      );
    }
    if (message.body.kind === 'VOTE')
      return voted(state, { body: message.body, sig: message.sig });
    return state;
  }
  switch (message.kind) {
    case 'PROPOSAL':
      return proposal(state, message, id, checked);
    case 'VOTE_CERTIFICATE':
      return commit(state, message);
    case 'EPOCH_GRANT':
      return grant(state, message, id);
    case 'BASE_CERTIFICATE':
      return opening ? open(state, message, opening) : state;
    default:
      return state;
  }
}

function change(state: EpochState, event: EpochEvent): EpochState {
  const epoch = current(state);
  switch (event.kind) {
    case 'receive':
      return isVerified(event.packet)
        ? receive(state, event.packet, event.gameChecked === true)
        : state;
    case 'clash-evidence': {
      const first = event.first.message;
      const second = event.second.message;
      if (
        !isVerified(event.first) ||
        !isVerified(event.second) ||
        !('body' in first) ||
        first.body.kind !== 'ENTRY' ||
        !('body' in second) ||
        second.body.kind !== 'ENTRY'
      )
        return state;
      const left = first.body;
      const right = second.body;
      const known = state.epochs.find((item) => item.number === left.epoch);
      if (
        !scope(state, left) ||
        !scope(state, right) ||
        !known ||
        left.seat !== known.authority ||
        right.seat !== left.seat ||
        left.epoch !== right.epoch ||
        left.revision !== right.revision ||
        left.revision <= known.base.revision ||
        event.first.id === event.second.id
      )
        return state;
      return accuse(state, [
        { body: left, sig: first.sig },
        { body: right, sig: second.sig },
      ]);
    }
    case 'offer':
      return state.seat === epoch.authority && drafts.has(event.draft)
        ? stage(state, {
            body: event.draft.body,
            tip: event.draft.tip,
            action: event.draft.action,
            authorityDraft: true,
          })
        : state;
    case 'pause': {
      if (
        !epoch.members.includes(event.absent) ||
        state.absent.includes(event.absent) ||
        state.phase === 'ended' ||
        state.phase === 'removed'
      )
        return state;
      // Recovery goes on when this seat returns. Only the time limit ends the match.
      return {
        ...state,
        phase: state.phase === 'recovering' ? 'recovering' : 'paused',
        absent: [...state.absent, event.absent],
      };
    }
    case 'removal-window':
      return (state.phase === 'playing' || state.phase === 'paused') &&
        (state.information === 'open' || event.seat !== epoch.authority) &&
        epoch.members.length >= 3 &&
        epoch.members.includes(event.seat) &&
        state.removable === null &&
        !state.result
        ? {
            ...state,
            phase: 'paused',
            absent: state.absent.includes(event.seat)
              ? state.absent
              : [...state.absent, event.seat],
            removable: event.seat,
          }
        : state;
    case 'reconnect': {
      if (!state.absent.includes(event.seat) || event.seat === state.removable)
        return state;
      const absent = state.absent.filter((seat) => seat !== event.seat);
      return {
        ...state,
        phase:
          state.phase === 'paused' && absent.length === 0
            ? 'playing'
            : state.phase,
        absent,
      };
    }
    case 'consent': {
      const removed = state.removable;
      if (
        state.phase !== 'paused' ||
        removed === null ||
        state.absent.length !== 1 ||
        state.result ||
        state.consent ||
        state.seat === null ||
        state.seat === removed ||
        !epoch.members.includes(state.seat)
      )
        return state;
      return {
        ...state,
        consent: {
          kind: 'CONSENT',
          room: state.room,
          start: state.start,
          epoch: epoch.number,
          seat: state.seat,
          removed,
          tip: state.localVote?.tip ?? state.head,
        },
      };
    }
    case 'choose-base':
      return chooseBase(state);
    case 'stop':
      return stop(state, event.reason);
  }
}

function recordOf(state: EpochState): EpochRecord {
  const { history, ...record } = state;
  void history;
  return record;
}

/** Pure. A store effect is a compare-and-swap from the previous durable state. */
export function transitionEpoch(
  state: EpochState,
  event: EpochEvent,
): EpochEffect {
  const next = change(state, event);
  return next === state
    ? { kind: 'none' }
    : {
        kind: 'store',
        previous: state,
        state: next,
        record: recordOf(next),
        append: next.history.slice(state.history.length),
      };
}

/**
 * Call only with the latest successfully persisted state. Serialize load, transition,
 * persistence and signature release per match, including across tabs. Re-read after restart.
 */
export function signingIntents(
  state: EpochState,
): readonly Body<'ENTRY' | 'VOTE' | 'CONSENT' | 'BASE'>[] {
  const epoch = current(state);
  if (
    state.seat === null ||
    state.phase === 'ended' ||
    state.phase === 'removed'
  )
    return [];
  const vote = state.localVote;
  // CONSENT names this stored draft as its tip, so the others need the same ENTRY to recover.
  const draft = vote?.authorityDraft ? [vote.body] : [];
  if (state.localBase) return [...draft, state.localBase];
  if (state.consent) return [...draft, state.consent];
  if (!vote || !canVote(state, epoch)) return [];
  const body: Body<'VOTE'> = {
    kind: 'VOTE',
    room: state.room,
    start: state.start,
    epoch: epoch.number,
    seat: state.seat,
    tip: vote.tip,
  };
  return vote.authorityDraft ? [vote.body, body] : [body];
}
