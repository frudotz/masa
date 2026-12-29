import { CANDIDATE_BYTES, CANDIDATES, SDP_BYTES, SEATS } from './limits';
import { byteLength } from './secrets';

export const PROTOCOL = 'masa.v1';
export const ROOM_ID = /^[A-Z2-7]{24}$/;
const CODE = /^[A-Z2-7]{8}$/;
const SECRET = /^[A-Za-z0-9_-]{22}$/;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const HASH = /^[0-9a-f]{64}$/;
const PUBLIC_KEY = /^04[0-9a-f]{128}$/;
/** Control, unassigned and invisible or direction-changing characters. Emoji need U+200D and U+FE0F. */
const UNSAFE_NAME =
  /[\u034f\p{Cc}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\u00ad\u061c\u115f\u1160\u180e\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\u2800\u3164\ufeff\uffa0\ufff9-\ufffb]/u;
/** A name of joiners, selectors or marks alone would look empty. */
const VISIBLE_NAME = /[\p{L}\p{N}\p{P}\p{S}]/u;
const NAME_LENGTH = 24;

type Check<T> = (value: unknown) => value is T;
type Checked<T> = T extends Check<infer V> ? V : never;

const text =
  (pattern: RegExp): Check<string> =>
  (value): value is string =>
    typeof value === 'string' && pattern.test(value);
const flag: Check<boolean> = (value): value is boolean =>
  typeof value === 'boolean';
const integer =
  (maximum: number): Check<number> =>
  (value): value is number =>
    // -0 is equal to 0, but a signed body refuses it.
    Number.isInteger(value) &&
    !Object.is(value, -0) &&
    Number(value) >= 0 &&
    Number(value) <= maximum;
const literal =
  <const T>(expected: T): Check<T> =>
  (value): value is T =>
    value === expected;
const nullable =
  <T>(check: Check<T>): Check<T | null> =>
  (value): value is T | null =>
    value === null || check(value);
/** Exact fields: an unknown or missing one refuses the whole message. */
const record =
  <const T extends Record<string, Check<unknown>>>(shape: T) =>
  (value: unknown): value is { readonly [K in keyof T]: Checked<T[K]> } => {
    if (typeof value !== 'object' || value === null || Array.isArray(value))
      return false;
    const fields = value as Record<string, unknown>;
    const keys = Object.keys(shape);
    return (
      Object.keys(fields).length === keys.length &&
      keys.every(
        (key) => Object.hasOwn(fields, key) && shape[key]!(fields[key]),
      )
    );
  };

const name: Check<string> = (value): value is string =>
  typeof value === 'string' &&
  value === value.normalize('NFC').trim() &&
  value.length > 0 &&
  value.length <= NAME_LENGTH &&
  !UNSAFE_NAME.test(value) &&
  VISIBLE_NAME.test(value);

const guest = { name, resume: text(HASH) };
export const isCreate = record(guest);
export const isJoin = record({
  room: text(ROOM_ID),
  secret: text(SECRET),
  ...guest,
});
export const isKnock = record({ code: text(CODE), ...guest });
export const isResume = record({
  room: text(ROOM_ID),
  current: text(TOKEN),
  next: text(HASH),
});
export type Guest = Checked<typeof isCreate>;

const seat = integer(SEATS - 1);
const sdp: Check<string> = (value): value is string =>
  typeof value === 'string' &&
  value.startsWith('v=0') &&
  byteLength(value) <= SDP_BYTES;
const candidate = record({
  candidate: ((value) =>
    typeof value === 'string' &&
    (value === '' || value.startsWith('candidate:')) &&
    byteLength(value) <= CANDIDATE_BYTES) as Check<string>,
  sdpMid: nullable(text(/^[\w-]{1,32}$/)),
  sdpMLineIndex: nullable(integer(16)),
});
const candidates = ((value) =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.length <= CANDIDATES &&
  value.every(candidate)) as Check<readonly Checked<typeof candidate>[]>;
const description = ((value) =>
  value === 'offer' || value === 'answer') as Check<'offer' | 'answer'>;

const command = {
  register: record({
    type: literal('register'),
    signingKey: text(PUBLIC_KEY),
    relayKey: nullable(text(PUBLIC_KEY)),
  }),
  description: record({
    type: literal('description'),
    to: seat,
    kind: description,
    sdp,
  }),
  candidates: record({ type: literal('candidates'), to: seat, candidates }),
  admit: record({
    type: literal('admit'),
    knock: text(SECRET),
    accept: flag,
  }),
  kick: record({ type: literal('kick'), seat }),
  lock: record({ type: literal('lock'), locked: flag }),
  rotate: record({ type: literal('rotate') }),
  next: record({ type: literal('next') }),
  leave: record({ type: literal('leave') }),
  /** Asks for everything again. `match` names an earlier match, null the current one. */
  state: record({
    type: literal('state'),
    match: nullable(text(/^[A-Z2-7]{16}$/)),
  }),
  missing: record({ type: literal('missing'), seat }),
  return: record({ type: literal('return') }),
  remove: record({ type: literal('remove'), seat }),
};
export type Command = Checked<(typeof command)[keyof typeof command]>;

export function parseCommand(raw: string): Command | null {
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return null;
    const type: unknown = (value as { type?: unknown }).type;
    if (typeof type !== 'string' || !Object.hasOwn(command, type)) return null;
    return command[type as keyof typeof command](value) ? value : null;
  } catch {
    return null;
  }
}

export type ErrorCode =
  /** Not a known message, or a field is wrong. */
  | 'format'
  /** Known, but this seat may not do it, or not now. */
  | 'refused'
  /** Too many changes. Try again some minutes later. */
  | 'rate'
  /** The receiver has no open socket, or it is a relay frame for an earlier hub. */
  | 'offline'
  /** A signing key cannot change during a match. */
  | 'key-locked'
  /** This seat is out of the match for good. */
  | 'removed'
  /** The relay frame belongs to another epoch. */
  | 'epoch'
  | 'relay-off'
  /** The storage failed or something else came first. Nothing changed. */
  | 'unavailable'
  | 'quota';
