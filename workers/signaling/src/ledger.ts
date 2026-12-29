/** Daily budget of ADR-0007. Pure, so that every threshold can be tested without a Worker. */
const DAY_MS = 86_400_000;
export const dayOf = (ms: number): number => Math.floor(ms / DAY_MS);
export const nextReset = (ms: number): number => (dayOf(ms) + 1) * DAY_MS;

export type Usage = {
  readonly workerRequests: number;
  readonly requests: number;
  readonly rows: number;
  readonly activeMs: number;
};
type Pool = 'rooms' | 'relay';
/** `room` creates one, `extend` prolongs one, `first` and `renew` are relay leases. */
export type Kind = 'room' | 'extend' | 'first' | 'renew';
export type Ledger = {
  readonly day: number;
  /** Blocks and leases by group of networks, see `groupOf`. No address and no hash of one. */
  readonly networks: Readonly<Record<Pool, readonly number[]>>;
} & Readonly<Record<Pool, Usage>>;
export const NETWORKS = 64;

/** Free plan per account and UTC day (R-01). 13,000 GB-s at 128 MB, in milliseconds. */
export const LIMITS: Usage = {
  workerRequests: 100_000,
  requests: 100_000,
  rows: 100_000,
  activeMs: 101_562_500,
};
/** Percent of the account share. The missing 10% is the reserve and is never handed out. */
export const SPLIT: Readonly<Record<Pool, Usage>> = {
  rooms: { workerRequests: 90, requests: 60, rows: 85, activeMs: 30 },
  relay: { workerRequests: 0, requests: 30, rows: 5, activeMs: 60 },
};
export const LEASE_FRAMES = 300;
export const COST: Readonly<Record<Pool, Usage>> = {
  rooms: { workerRequests: 36, requests: 55, rows: 94, activeMs: 20_000 },
  relay: {
    workerRequests: 0,
    requests: LEASE_FRAMES / 20 + 1,
    // The ledger, and the room's own count of its leases.
    rows: 2,
    activeMs: LEASE_FRAMES * 50 + 100,
  },
};
/**
 * What one room block really covers. A room that needs more must reserve another block.
 * DO requests: 36 HTTP and code lookups + 240 messages at 20:1 + 3 alarms + 1 reservation, and
 * 40 optional frames during a live lease at 20:1 + 1 to spare = 55.
 */
export const BLOCK = { requests: 36, messages: 240, rows: 94 };

const STOP: Readonly<Record<Kind, number>> = {
  room: 95,
  extend: 100,
  first: 70,
  renew: 95,
};
const CODES_STOP = 85;
/**
 * Percent of a pool that one group of networks may use, so that one address cannot take the day.
 * What is running may go on after nothing new begins. At least a few in a tiny share.
 */
const NETWORK_STOP: Readonly<Record<Kind, number>> = {
  room: 10,
  extend: 20,
  first: 10,
  renew: 20,
};
const NETWORK_LEAST: Readonly<Record<Kind, number>> = {
  room: 5,
  extend: 10,
  first: 5,
  renew: 20,
};
const RELAY_WARNING = 70;

export type Denied = {
  readonly ok: false;
  /** `room`, `seat`: this room or this seat used all it may ever use. Others can go on. */
  readonly reason: 'daily' | 'unknown' | 'room' | 'seat';
  readonly resetAt: number;
};
export type Reserved = {
  readonly ok: true;
  /** From 85% on, new rooms are reachable by link only. */
  readonly code: boolean;
  /** Relay is getting scarce. The lobby shows this. */
  readonly scarce: boolean;
};
export type Reservation = Reserved | Denied;

export const denied = (reason: Denied['reason'], now: number): Denied => ({
  ok: false,
  reason,
  resetAt: nextReset(now),
});

const keys = Object.keys(LIMITS) as (keyof Usage)[];
const usage = (value: (key: keyof Usage) => number): Usage => ({
  workerRequests: value('workerRequests'),
  requests: value('requests'),
  rows: value('rows'),
  activeMs: value('activeMs'),
});
const empty = usage(() => 0);
const zeros: readonly number[] = Array<number>(NETWORKS).fill(0);
const noNetworks = { rooms: zeros, relay: zeros };
export const newLedger = (day: number): Ledger => ({
  day,
  networks: noNetworks,
  rooms: empty,
  relay: empty,
});
/** Nothing left today. Written when the count was lost, so the service opens again tomorrow. */
export const closedLedger = (day: number): Ledger => ({
  day,
  networks: noNetworks,
  rooms: LIMITS,
  relay: LIMITS,
});

/** Missing or malformed configuration means no budget. */
export function parseShare(value: unknown): number {
  const share =
    typeof value === 'string' && value !== '' ? Number(value) : Number.NaN;
  return share > 0 && share <= 1 ? share : 0;
}

export const capacity = (pool: Pool, share: number): Usage =>
  usage((key) => Math.floor((LIMITS[key] * share * SPLIT[pool][key]) / 100));

const poolOf = (kind: Kind): Pool =>
  kind === 'first' || kind === 'renew' ? 'relay' : 'rooms';

/** Blocks or leases that one group of networks may have before `kind` is refused. */
export function networkLimit(kind: Kind, share: number): number {
  const pool = poolOf(kind);
  const cap = capacity(pool, share);
  const total = Math.min(
    ...keys
      .filter((key) => COST[pool][key] > 0)
      .map((key) => cap[key] / COST[pool][key]),
  );
  return Math.max(
    NETWORK_LEAST[kind],
    Math.floor((total * NETWORK_STOP[kind]) / 100),
  );
}

export function parseLedger(value: unknown): Ledger | null {
  const ledger = value as Partial<Ledger> | null;
  const isCount = (count: unknown) =>
    Number.isSafeInteger(count) && Number(count) >= 0;
  const valid = (used: Usage | undefined) =>
    keys.every((key) => isCount(used?.[key]));
  const isGroups = (counts: unknown) =>
    Array.isArray(counts) &&
    counts.length === NETWORKS &&
    counts.every(isCount);
  return ledger &&
    Number.isSafeInteger(ledger.day) &&
    isGroups(ledger.networks?.rooms) &&
    isGroups(ledger.networks?.relay) &&
    valid(ledger.rooms) &&
    valid(ledger.relay)
    ? (ledger as Ledger)
    : null;
}

/** Charges the worst case in advance. Returns null when the threshold or the cap is reached. */
export function charge(
  ledger: Ledger,
  kind: Kind,
  share: number,
  network: number | null = null,
): { readonly ledger: Ledger; readonly reserved: Reserved } | null {
  const pool = poolOf(kind);
  const reached = (of: Pool, state: Ledger, percent: number) => {
    const cap = capacity(of, share);
    return keys.some(
      (key) => COST[of][key] > 0 && state[of][key] * 100 >= percent * cap[key],
    );
  };
  const cap = capacity(pool, share);
  const next = usage((key) => ledger[pool][key] + COST[pool][key]);
  if (
    reached(pool, ledger, STOP[kind]) ||
    keys.some((key) => next[key] > cap[key])
  )
    return null;
  let { networks } = ledger;
  if (network !== null) {
    const used = networks[pool][network]!;
    if (used >= networkLimit(kind, share)) return null;
    networks = { ...networks, [pool]: networks[pool].with(network, used + 1) };
  }
  const after = { ...ledger, networks, [pool]: next };
  return {
    ledger: after,
    reserved: {
      ok: true,
      code: !reached('rooms', ledger, CODES_STOP),
      scarce: reached('relay', after, RELAY_WARNING),
    },
  };
}
