import { canonical, canonicalBytes } from '@masa/game-engine';
import type { Json } from '@masa/game-sdk';

export const WIRE_VERSION = 1;
export const WIRE_LIMITS = Object.freeze({
  bytes: 16_384,
  depth: 20,
  string: 4_096,
  nodes: 2_048,
  fields: 64,
});
export const MAX_SEATS = 8;

type Check<T> = (value: unknown) => value is T;
type Checked<T> = T extends Check<infer V> ? V : never;

const literal =
  <const T extends Json>(expected: T): Check<T> =>
  (value): value is T =>
    value === expected;
const integer =
  (minimum: number, maximum = Number.MAX_SAFE_INTEGER): Check<number> =>
  (value): value is number =>
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    !Object.is(value, -0) &&
    value >= minimum &&
    value <= maximum;
const text =
  (pattern: RegExp): Check<string> =>
  (value): value is string =>
    typeof value === 'string' && pattern.test(value);
const either =
  <T extends readonly Check<unknown>[]>(
    ...checks: T
  ): Check<Checked<T[number]>> =>
  (value): value is Checked<T[number]> =>
    checks.some((check) => check(value));
const list =
  <T>(check: Check<T>, minimum: number, maximum: number): Check<readonly T[]> =>
  (value): value is readonly T[] =>
    Array.isArray(value) &&
    value.length >= minimum &&
    value.length <= maximum &&
    value.every(check);
function record<const T extends Record<string, Check<unknown>>>(shape: T) {
  const keys = Object.keys(shape);
  return (
    value: unknown,
  ): value is { readonly [K in keyof T]: Checked<T[K]> } => {
    if (
      value === null ||
      typeof value !== 'object' ||
      Object.getPrototypeOf(value) !== Object.prototype ||
      Object.keys(value).length !== keys.length
    )
      return false;
    const fields = value as Record<string, unknown>;
    return keys.every(
      (key) => Object.hasOwn(fields, key) && shape[key]?.(fields[key]),
    );
  };
}

// Both parse entry points run the bounded JSON tree policy before applying schemas.
const json = ((value) => value !== undefined) as Check<Json>;
const id = text(/^[A-Za-z0-9_-]{1,64}$/);
const digest = text(/^masa-json-i1-sha256-v1:[0-9a-f]{64}$/);
const rawKey = text(/^04[0-9a-f]{128}$/);
const signature = text(/^[0-9a-f]{128}$/);
const secret = text(/^[0-9a-f]{64}$/);
const seat = integer(0, MAX_SEATS - 1);
const epoch = integer(1, 0xffff_ffff);
const tip = record({ revision: integer(0), hash: digest });
const match = { room: id, start: digest, epoch };
const position = { ...match, revision: integer(1), previous: digest };
const endorsement = record({ seat, sig: signature });
const endorsements = list(endorsement, 2, MAX_SEATS);
const seats = list(seat, 0, MAX_SEATS);
/** Ascending and unique. A draw names every seat that shares it, and nobody won an empty list. */
const winners = ((value) =>
  seats(value) &&
  value.every(
    (item, index) => index === 0 || item > value[index - 1]!,
  )) as Check<readonly number[]>;
const result = either(literal(null), record({ winners }));
const signed = <T>(body: Check<T>) => record({ body, sig: signature });

const roster = record({
  kind: literal('ROSTER'),
  room: id,
  members: list(
    record({
      seat,
      sessionGeneration: integer(1),
      signingKey: rawKey,
      connectionGeneration: integer(1),
      relayKey: either(literal(null), rawKey),
    }),
    2,
    MAX_SEATS,
  ),
});
const start = record({
  kind: literal('START'),
  room: id,
  match: id,
  roster: digest,
  game: id,
  rules: integer(1),
  settings: json,
  information: either(literal('open'), literal('hidden')),
  authority: seat,
});
const action = record({
  kind: literal('ACTION'),
  ...position,
  seat,
  actionId: integer(1),
  payload: json,
});
const entry = record({
  kind: literal('ENTRY'),
  ...position,
  seat,
  at: integer(0),
  /** Seat whose signed ACTION caused this entry, or null for the authority's own bookkeeping. */
  actor: either(literal(null), seat),
  input: either(literal(null), digest),
  event: digest,
  result,
});
const vote = record({ kind: literal('VOTE'), ...match, seat, tip });
const consent = record({
  kind: literal('CONSENT'),
  ...match,
  seat,
  removed: seat,
  tip,
});
const grant = record({
  kind: literal('GRANT'),
  ...match,
  removed: seat,
  members: list(seat, 2, MAX_SEATS),
  authority: seat,
  consents: digest,
  previousOpening: digest,
});
const base = record({
  kind: literal('BASE'),
  ...match,
  seat,
  grant: digest,
  tip,
});
const dicePosition = { ...match, roll: integer(1), attempt: epoch };
const diceCommit = record({
  kind: literal('DICE_COMMIT'),
  ...dicePosition,
  seat,
  commitment: digest,
});
const diceNonce = record({
  kind: literal('DICE_NONCE'),
  ...dicePosition,
  seat,
  commitment: digest,
  nonce: secret,
});
const diceReveal = record({
  kind: literal('DICE_REVEAL'),
  ...dicePosition,
  seat,
  commitment: digest,
  secret,
});
const fleetCommit = record({
  kind: literal('FLEET_COMMIT'),
  ...match,
  seat,
  commitment: digest,
});
const fleetAnswer = record({
  kind: literal('FLEET_ANSWER'),
  ...position,
  seat,
  shot: digest,
  answer: either(literal('miss'), literal('hit'), literal('sunk')),
});
const fleetReveal = record({
  kind: literal('FLEET_REVEAL'),
  ...match,
  seat,
  salt: secret,
  layout: json,
});

export const isSignedBody = either(
  roster,
  action,
  entry,
  vote,
  consent,
  grant,
  base,
  diceCommit,
  diceNonce,
  diceReveal,
  fleetCommit,
  fleetAnswer,
  fleetReveal,
  record({ kind: literal('START_VOTE'), room: id, start: digest, seat }),
);
type SignedBody = Checked<typeof isSignedBody>;
const signedBody = signed(isSignedBody);

const startCertificate = record({
  kind: literal('START_CERTIFICATE'),
  start,
  roster: signed(roster),
  signatures: endorsements,
});
const voteCertificate = record({
  kind: literal('VOTE_CERTIFICATE'),
  ...match,
  tip,
  signatures: endorsements,
});
const baseCertificate = record({
  kind: literal('BASE_CERTIFICATE'),
  ...match,
  grant: digest,
  tip,
  signatures: endorsements,
});
const consentCertificate = record({
  kind: literal('CONSENT_CERTIFICATE'),
  consents: list(signed(consent), 2, MAX_SEATS),
});
const grantMessage = record({
  kind: literal('EPOCH_GRANT'),
  grant: signed(grant),
  certificate: consentCertificate,
});
const proposal = record({
  kind: literal('PROPOSAL'),
  entry: signed(entry),
  action: either(literal(null), signed(action)),
});
const view = record({
  kind: literal('VIEW'),
  ...match,
  tip,
  viewer: either(seat, literal('spectator')),
  viewHash: digest,
  payload: json,
  format: either(literal('snapshot'), literal('event')),
});
const sync = record({ kind: literal('SYNC'), ...match, tip });

export const isWireMessage = either(
  signedBody,
  startCertificate,
  voteCertificate,
  baseCertificate,
  consentCertificate,
  grantMessage,
  proposal,
  view,
  sync,
);
const envelope = record({
  version: literal(WIRE_VERSION),
  payload: isWireMessage,
});

export type WireMessage = Checked<typeof isWireMessage>;
export type WireEnvelope = Checked<typeof envelope>;
export type Body<K extends SignedBody['kind'] = SignedBody['kind']> = Extract<
  SignedBody,
  { kind: K }
>;
export type Signed<B extends SignedBody = SignedBody> = {
  readonly body: B;
  readonly sig: string;
};
export type Message<K extends Exclude<WireMessage, Signed>['kind']> = Extract<
  WireMessage,
  { kind: K }
>;
export type Tip = Checked<typeof tip>;

const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const unsafeKeys = new Set(['__proto__', 'prototype', 'constructor']);

/** Cheap lexical bounds before UTF-8 decoding, JSON.parse, key sorting or signature verification. */
function preflight(bytes: Uint8Array): boolean {
  if (bytes.length === 0 || bytes.length > WIRE_LIMITS.bytes) return false;
  let depth = 0;
  let stringBytes = 0;
  let quoted = false;
  let escape = false;
  for (const byte of bytes) {
    if (quoted) {
      if (byte === 34 && !escape) {
        quoted = false;
        continue;
      }
      if (++stringBytes > WIRE_LIMITS.string) return false;
      escape = byte === 92 && !escape;
    } else if (byte === 34) {
      quoted = true;
      stringBytes = 0;
    } else if (byte === 123 || byte === 91) {
      if (++depth > WIRE_LIMITS.depth) return false;
    } else if (byte === 125 || byte === 93) {
      if (--depth < 0) return false;
    }
  }
  return !quoted && depth === 0;
}

function boundedTree(value: unknown): boolean {
  const stack = [value];
  let nodes = 0;
  while (stack.length > 0) {
    const next = stack.pop();
    if (++nodes > WIRE_LIMITS.nodes) return false;
    if (next === null || typeof next !== 'object') continue;
    const keys = Object.keys(next);
    if (
      keys.length > WIRE_LIMITS.fields ||
      keys.some((key) => unsafeKeys.has(key))
    )
      return false;
    stack.push(...Object.values(next));
    Object.freeze(next);
  }
  return true;
}

/** Strict v1 canonical UTF-8. Unknown fields, duplicate keys and noncanonical numbers are rejected. */
export function parseWire(bytes: Uint8Array): WireEnvelope | null {
  if (!preflight(bytes)) return null;
  try {
    const source = decoder.decode(bytes);
    const value: unknown = JSON.parse(source);
    return boundedTree(value) && envelope(value) && canonical(value) === source
      ? value
      : null;
  } catch {
    return null;
  }
}

export function encodeWire(payload: WireMessage): Uint8Array<ArrayBuffer> {
  const bytes = canonicalBytes({ version: WIRE_VERSION, payload });
  if (!parseWire(bytes)) throw new TypeError('Invalid v1 wire message');
  return bytes;
}
