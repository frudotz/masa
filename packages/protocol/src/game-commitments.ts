import { hash } from '@masa/game-engine';
import type { Sha256 } from '@masa/game-engine';
import type { Json } from '@masa/game-sdk';
import type { Body } from './schema';
import { decodeHex, isVerified } from './signatures';
import type { Verified } from './signatures';

const saltPattern = /^[0-9a-f]{64}$/;
type EntryPosition = {
  readonly start: string;
  readonly epoch: number;
  readonly revision: number;
};

function sealed(
  sha256: Sha256,
  domain: string,
  { start, epoch, revision }: EntryPosition,
  value: Json,
  salt: string | null,
): Promise<string> {
  return hash(sha256, domain, [start, epoch, revision, salt, value]);
}

/**
 * The only way to fill `ENTRY.event`. Every seat of an open game recomputes it without a salt.
 * In a hidden game it needs a fresh random 32-byte salt. An event with hidden values must keep its
 * salt with the dealer, or a guest finds the card by trying the few possible events. A dealer who
 * certifies only what the whole table sees sends the salt to everybody, so that each vote covers
 * the same table. Never publish engine hashes there either.
 */
export async function eventDigest(
  sha256: Sha256,
  information: 'open' | 'hidden',
  position: EntryPosition,
  event: Json,
  salt: string | null,
): Promise<string> {
  if (
    information === 'hidden' ? !salt || !saltPattern.test(salt) : salt !== null
  )
    throw new TypeError('Only hidden games salt events, and they always do');
  return sealed(sha256, 'entry-event', position, event, salt);
}

/**
 * Every seat sees every signed ACTION. Put `{ sealed }` in its payload when the move is private,
 * and send payload and salt to the authority alone, who checks them with this function.
 */
export async function sealAction(
  sha256: Sha256,
  position: EntryPosition,
  payload: Json,
  salt: string,
): Promise<{ readonly sealed: string }> {
  if (!saltPattern.test(salt)) throw new TypeError('Expected a 32-byte salt');
  return {
    sealed: await sealed(sha256, 'sealed-action', position, payload, salt),
  };
}

export function diceCommitment(
  sha256: Sha256,
  start: string,
  roll: number,
  secret: string,
): Promise<string> {
  return hash(sha256, 'dice-commitment', [start, roll, secret]);
}

type DiceScope = {
  readonly room: string;
  readonly start: string;
  readonly epoch: number;
  readonly roll: number;
  readonly authority: number;
  readonly roller: number;
  /** Seats in fixed cyclic turn order. */
  readonly members: readonly number[];
};
export type DiceRound = DiceScope & {
  readonly attempt: number;
  readonly contributor: number;
  readonly commitment: string | null;
  readonly nonce: string | null;
  readonly opened: number | null;
  readonly retired: readonly {
    readonly commitment: string | null;
    readonly nonce: string | null;
  }[];
};

function successor(members: readonly number[], authority: number): number {
  const index = members.indexOf(authority);
  const next = members[(index + 1) % members.length];
  if (index < 0 || next === undefined || next === authority)
    throw new TypeError('Invalid dice roster');
  return next;
}

export function diceRound(scope: DiceScope): DiceRound {
  if (
    scope.members.length < 2 ||
    scope.members.length > 8 ||
    new Set(scope.members).size !== scope.members.length ||
    !scope.members.includes(scope.roller)
  )
    throw new TypeError('Invalid dice roster');
  const substitute = successor(scope.members, scope.authority);
  return {
    ...scope,
    members: [...scope.members],
    attempt: scope.epoch,
    contributor: scope.authority === scope.roller ? substitute : scope.roller,
    commitment: null,
    nonce: null,
    opened: null,
    retired: [],
  };
}

/**
 * Call once per verified new epoch, with the selected base's dice state. If authority and
 * contributor both stay, the same commitment and nonce stay too: the authority may already know
 * the result, so a leaving guest must not buy it a new roll.
 * The contributor must not get one either. So the authority sends DICE_REVEAL only after the draft
 * ENTRY with this roll is durable: then every later base contains the roll.
 */
export function retryDice(
  round: DiceRound,
  next: Pick<DiceScope, 'epoch' | 'authority' | 'members'>,
): DiceRound {
  if (round.opened !== null) return round;
  if (
    next.epoch !== round.epoch + 1 ||
    next.members.length !== round.members.length - 1 ||
    !next.members.every((seat) => round.members.includes(seat))
  )
    throw new TypeError('Dice retry requires a certified roster shrink');
  if (
    next.authority === round.authority &&
    next.members.includes(round.contributor)
  )
    return { ...round, epoch: next.epoch, members: [...next.members] };
  const contributor = successor(next.members, next.authority);
  return {
    ...round,
    ...next,
    members: [...next.members],
    attempt: next.epoch,
    contributor,
    commitment: null,
    nonce: null,
    retired: [
      ...round.retired,
      { commitment: round.commitment, nonce: round.nonce },
    ],
  };
}

async function deriveRoll(
  sha256: Sha256,
  round: DiceRound,
  secret: string,
  sides: number,
): Promise<number> {
  const limit = Math.floor(2 ** 32 / sides) * sides;
  for (let block = 0; block < 128; block++) {
    const digest = await hash(sha256, 'dice-result', [
      round.start,
      round.roll,
      round.attempt,
      round.commitment,
      round.nonce,
      secret,
      sides,
      block,
    ]);
    const bytes = decodeHex(digest.slice(digest.indexOf(':') + 1));
    const view = new DataView(bytes.buffer);
    for (let offset = 0; offset < bytes.length; offset += 4) {
      const word = view.getUint32(offset);
      if (word < limit) return 1 + (word % sides);
    }
  }
  throw new Error('Dice sampling exhausted');
}

/** Only the game coordinator can attest that a commitment is in the chosen committed log. */
export async function applyDice(
  sha256: Sha256,
  round: DiceRound,
  verified: Verified,
  commitmentIsCommitted: boolean,
  sides: number,
): Promise<DiceRound | null> {
  const message = verified.message;
  if (!isVerified(verified) || !('body' in message)) return null;
  const body = message.body;
  if (
    body.kind !== 'DICE_COMMIT' &&
    body.kind !== 'DICE_NONCE' &&
    body.kind !== 'DICE_REVEAL'
  )
    return null;
  if (
    body.room !== round.room ||
    body.start !== round.start ||
    body.epoch !== round.epoch ||
    body.roll !== round.roll ||
    body.attempt !== round.attempt ||
    round.opened !== null
  )
    return null;
  if (body.kind === 'DICE_COMMIT') {
    return commitmentIsCommitted &&
      round.commitment === null &&
      body.seat === round.authority &&
      !round.retired.some((item) => item.commitment === body.commitment)
      ? { ...round, commitment: body.commitment }
      : null;
  }
  if (round.commitment !== body.commitment) return null;
  if (body.kind === 'DICE_NONCE') {
    return round.nonce === null &&
      body.seat === round.contributor &&
      !round.retired.some((item) => item.nonce === body.nonce)
      ? { ...round, nonce: body.nonce }
      : null;
  }
  if (!Number.isInteger(sides) || sides < 2 || sides > 256)
    throw new TypeError('Invalid dice sides');
  if (
    round.nonce === null ||
    body.seat !== round.authority ||
    (await diceCommitment(sha256, round.start, round.roll, body.secret)) !==
      round.commitment
  )
    return null;
  return {
    ...round,
    opened: await deriveRoll(sha256, round, body.secret, sides),
  };
}

export function fleetCommitment(
  sha256: Sha256,
  start: string,
  seat: number,
  layout: Json,
  salt: string,
): Promise<string> {
  return hash(sha256, 'fleet-layout', [start, seat, salt, layout]);
}

export async function verifyFleetOpening(
  sha256: Sha256,
  commitment: Body<'FLEET_COMMIT'>,
  reveal: Body<'FLEET_REVEAL'>,
): Promise<boolean> {
  return (
    commitment.room === reveal.room &&
    commitment.start === reveal.start &&
    commitment.epoch === reveal.epoch &&
    commitment.seat === reveal.seat &&
    commitment.commitment ===
      (await fleetCommitment(
        sha256,
        reveal.start,
        reveal.seat,
        reveal.layout,
        reveal.salt,
      ))
  );
}

/**
 * The same opening for a nonce carried by a signed ACTION. The coordinator supplies
 * the committed round, verifies the ACTION's signature and position, and binds
 * nonce, result and opening to the ENTRY. No standalone DICE_* messages here.
 */
export async function openCommittedRoll(
  sha256: Sha256,
  round: DiceRound,
  seat: number,
  nonce: string,
  secret: string,
): Promise<number | null> {
  if (
    round.opened !== null ||
    round.nonce !== null ||
    seat !== round.contributor ||
    !saltPattern.test(nonce) ||
    !saltPattern.test(secret) ||
    round.retired.some((item) => item.nonce === nonce) ||
    (await diceCommitment(sha256, round.start, round.roll, secret)) !==
      round.commitment
  )
    return null;
  return deriveRoll(sha256, { ...round, nonce }, secret, 6);
}
