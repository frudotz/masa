import { expect, test } from 'vitest';
import {
  BLOCK,
  capacity,
  charge,
  closedLedger,
  COST,
  LIMITS,
  newLedger,
  nextReset,
  parseLedger,
  parseShare,
  SPLIT,
} from './ledger';
import type { Kind, Ledger } from './ledger';

function fill(kind: Kind, share: number, start: Ledger = newLedger(1)) {
  let ledger = start;
  let count = 0;
  let codes = 0;
  let firstScarce = 0;
  for (;;) {
    const result = charge(ledger, kind, share);
    if (!result) return { count, codes, firstScarce, ledger };
    ledger = result.ledger;
    count++;
    if (result.reserved.code) codes++;
    if (result.reserved.scarce) firstScarce ||= count;
  }
}
/** The block that crosses a threshold is still handed out. */
const until = (pool: 'rooms' | 'relay', percent: number, share: number) => {
  const cap = capacity(pool, share);
  const keys = (['workerRequests', 'requests', 'rows', 'activeMs'] as const) //
    .filter((key) => COST[pool][key] > 0);
  return Math.min(
    ...keys.map((key) =>
      Math.ceil((cap[key] * percent) / 100 / COST[pool][key]),
    ),
  );
};

test('thresholds of ADR-0007: 70% first leases, 85% codes, 95% rooms and renewals', () => {
  for (const share of [1, 0.5, 0.25, 0.01]) {
    const rooms = fill('room', share);
    const first = fill('first', share);
    const renewals = fill('renew', share);
    expect(rooms.count).toBe(until('rooms', 95, share));
    expect(rooms.codes).toBe(until('rooms', 85, share));
    expect(first.count).toBe(until('relay', 70, share));
    expect(first.firstScarce).toBe(first.count);
    expect(renewals.count).toBe(until('relay', 95, share));
  }
  expect(fill('room', 0.5).count).toBe(430);
  expect(fill('first', 0.5).count).toBe(657);
});

test('running rooms may use the last 5%, and nothing passes the cap', () => {
  const full = fill('room', 0.5);
  const extended = fill('extend', 0.5, full.ledger);
  expect(extended.count).toBeGreaterThan(0);
  const cap = capacity('rooms', 0.5);
  for (const key of ['workerRequests', 'requests', 'rows', 'activeMs'] as const)
    expect(extended.ledger.rooms[key]).toBeLessThanOrEqual(cap[key]);
});

test('a full relay does not touch rooms, and the reverse', () => {
  const relay = fill('renew', 0.5).ledger;
  expect(fill('room', 0.5, relay).count).toBe(fill('room', 0.5).count);
  const rooms = fill('extend', 0.5).ledger;
  expect(fill('first', 0.5, rooms).count).toBe(fill('first', 0.5).count);
});

test('a group of networks gets a tenth of each pool, and a fifth for what is running', () => {
  const spend = (kind: Kind, share: number, start: Ledger, network = 3) => {
    let ledger = start;
    for (let count = 0; ; count++) {
      const result = charge(ledger, kind, share, network);
      if (!result) return { count, ledger };
      ledger = result.ledger;
    }
  };
  const rooms = spend('room', 0.5, newLedger(1));
  expect(rooms.count).toBe(45);
  const more = spend('extend', 0.5, rooms.ledger);
  expect(rooms.count + more.count).toBe(90);
  // The others notice nothing.
  expect(spend('room', 0.5, more.ledger, 4).count).toBe(45);
  // The relay is counted apart.
  const first = spend('first', 0.5, more.ledger);
  expect(first.count).toBe(93);
  expect(first.count + spend('renew', 0.5, first.ledger).count).toBe(187);
  expect(spend('first', 0.5, first.ledger, 4).count).toBe(93);
  // A tiny share still leaves a table for a family.
  expect(spend('room', 0.01, newLedger(1)).count).toBe(5);
});

test('10% of every resource is never handed out', () => {
  for (const key of ['workerRequests', 'requests', 'rows', 'activeMs'] as const)
    expect(SPLIT.rooms[key] + SPLIT.relay[key]).toBe(90);
});

test('a missing or wrong share means no budget', () => {
  for (const value of [undefined, null, '', 'x', '0', '-1', '1.1', 'NaN', 1])
    expect(parseShare(value)).toBe(0);
  expect(parseShare('0.5')).toBe(0.5);
  for (const kind of ['room', 'extend', 'first', 'renew'] as const) {
    expect(charge(newLedger(1), kind, 0)).toBeNull();
    expect(charge(closedLedger(1), kind, 1)).toBeNull();
  }
});

test('only a complete ledger counts', () => {
  const ledger = newLedger(3);
  expect(parseLedger(structuredClone(ledger))).toEqual(ledger);
  for (const bad of [
    null,
    1,
    {},
    { ...ledger, day: 0.5 },
    { ...ledger, relay: undefined },
    { ...ledger, networks: undefined },
    { ...ledger, networks: { rooms: ledger.networks.rooms } },
    { ...ledger, networks: { ...ledger.networks, relay: [0] } },
    {
      ...ledger,
      networks: {
        ...ledger.networks,
        rooms: ledger.networks.rooms.map(() => -1),
      },
    },
    { ...ledger, rooms: { ...ledger.rooms, rows: -1 } },
    { ...ledger, rooms: { ...ledger.rooms, rows: null } },
  ])
    expect(parseLedger(bad)).toBeNull();
});

test('a block covers what the ledger is charged for', () => {
  const { workerRequests, requests, rows } = COST.rooms;
  expect(BLOCK.requests).toBe(workerRequests);
  expect(BLOCK.rows).toBe(rows);
  expect(BLOCK.requests + BLOCK.messages / 20 + 3 + 3 + 1).toBe(requests);
  expect(LIMITS.rows).toBe(100_000);
  expect(nextReset(86_400_000)).toBe(2 * 86_400_000);
});
