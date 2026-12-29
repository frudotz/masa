import { afterEach, beforeEach, expect, test } from 'vitest';
import {
  add,
  beside,
  fit,
  flow,
  follow,
  forget,
  groupsOf,
  keep,
  narrow,
  put,
  quarters,
  recall,
  sortOut,
  together,
  step,
  wide,
  type Rack,
} from './rack';

/** Small seeded numbers, the same on every run. */
function dice(seed: number) {
  let state = seed;
  return (sides: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) | 0;
    return (state >>> 8) % sides;
  };
}
function check(rack: Rack, tiles: readonly number[], units: number, rows = 2) {
  const say = JSON.stringify(rack);
  expect(
    rack.map(([tile]) => tile).sort((a, b) => a - b),
    say,
  ).toEqual([...tiles].sort((a, b) => a - b));
  expect(
    rack.every((item) => item[1] < rows),
    say,
  ).toBe(true);
  for (const row of [0, 1, 2]) {
    const items = rack.filter((item) => item[1] === row);
    items.sort((a, b) => a[2] - b[2]);
    items.forEach((item, i) => {
      expect(Number.isInteger(item[2]), say).toBe(true);
      expect(item[2], say).toBeGreaterThanOrEqual(
        i ? items[i - 1]![2] + quarters : 0,
      );
      expect(item[2] + quarters, say).toBeLessThanOrEqual(units);
    });
  }
}
const row = (rack: Rack, which = 0) =>
  groupsOf(rack.filter((item) => item[1] === which));

test('any drop, step, draw and throw leaves every tile standing on the rack', () => {
  for (const units of [narrow, wide]) {
    const roll = dice(units);
    let hand = Array.from({ length: 14 }, (_, i) => i * 7);
    let rack = flow([hand.slice(0, 7), hand.slice(7)], units);
    for (let i = 0; i < 6000; i++) {
      const tile = hand[roll(hand.length)]!;
      const what = roll(10);
      if (what < 5) rack = put(rack, tile, roll(2), roll(units + 6) - 3, units);
      else if (what < 8) rack = step(rack, tile, roll(2) ? 1 : -1, units);
      else if (hand.length === 14) {
        const fresh = 100 + (i % 5);
        hand = [...hand.filter((id) => id !== fresh), fresh];
        rack = follow(rack, hand, units);
      } else {
        hand = hand.filter((id) => id !== tile);
        rack = follow(rack, hand, units);
      }
      check(rack, hand, units);
    }
  }
});

test('22 tiles of 101 stand on three shelves of a phone through every move', () => {
  for (const [units, rows] of [
    [narrow, 3],
    [56, 2],
  ] as const) {
    const roll = dice(units + 1);
    let hand = Array.from({ length: 21 }, (_, i) => i);
    let rack = flow([hand.slice(0, 7), hand.slice(7)], units, rows);
    for (let i = 0; i < 4000; i++) {
      const tile = hand[roll(hand.length)]!;
      const what = roll(12);
      if (what < 5)
        rack = put(rack, tile, roll(rows), roll(units + 6) - 3, units);
      else if (what < 8) rack = step(rack, tile, roll(2) ? 1 : -1, units);
      else if (what === 8) rack = fit(fit(rack, narrow, 3), units, rows);
      else if (hand.length < 22) {
        const fresh = 30 + (i % 70);
        if (!hand.includes(fresh)) hand = [...hand, fresh];
        rack = follow(rack, hand, units, rows);
      } else {
        hand = hand.filter((id) => id !== tile);
        rack = follow(rack, hand, units, rows);
      }
      check(rack, hand, units, rows);
    }
  }
});

test('the groups of a sorted rack stay apart on three shelves', () => {
  const tiles = Array.from({ length: 22 }, (_, i) => i);
  for (const sizes of [
    [4, 4, 4, 4, 6],
    [5, 3, 5, 3, 6],
    [2, 2, 2, 2, 2, 2, 2, 2, 2, 4],
    [8, 7, 7],
    [3, 5, 4, 4, 6],
  ]) {
    let at = 0;
    const groups = sizes.map((size) => tiles.slice(at, (at += size)));
    const rack = flow(groups, narrow, 3);
    check(rack, tiles, narrow, 3);
    expect(
      groupsOf(rack).sort((a, b) => a[0]! - b[0]!),
      sizes.join(),
    ).toEqual(groups);
  }
  // A run of ten is longer than a shelf and goes on below.
  check(
    flow([tiles.slice(0, 10), tiles.slice(10)], narrow, 3),
    tiles,
    narrow,
    3,
  );
});

test('sorting keeps every set together, however little room the loose tiles leave', () => {
  const tiles = Array.from({ length: 22 }, (_, i) => i);
  for (const [units, rows] of [
    [narrow, 3],
    [56, 2],
  ] as const)
    for (const sizes of [
      [],
      [3, 3, 3, 3, 3, 3],
      [5, 4, 4, 3],
      [3, 3, 3, 3],
      [2, 2, 2, 2, 2, 2, 2, 2, 2],
      [5, 5, 5, 4],
      [4, 3, 3, 3, 4, 4],
    ]) {
      let at = 0;
      const sets = sizes.map((size) => tiles.slice(at, (at += size)));
      const loose = tiles.slice(at).map((tile) => [tile]);
      const rack = sortOut(sets, loose, units, rows);
      check(rack, tiles, units, rows);
      for (const set of sets)
        // On one shelf or run on to the next; a loose tile may touch them.
        expect(
          together(rack, units, rows).some((group) =>
            group.join().includes(set.join()),
          ),
          `${units}: ${sizes.join()}`,
        ).toBe(true);
    }
});

test('a drop near a tile joins it, further away it stands alone, between two it pushes in', () => {
  let rack = flow([[1, 2, 3]], wide);
  rack = put(rack, 9, 0, 13, wide);
  expect(row(rack)).toEqual([[1, 2, 3, 9]]);
  rack = put(rack, 9, 0, 16, wide);
  expect(row(rack)).toEqual([[1, 2, 3], [9]]);
  rack = put(rack, 9, 0, 6, wide);
  expect(row(rack)).toEqual([[1, 2, 9, 3]]);
  // Pushed aside, groups do not run together.
  rack = [
    [1, 0, 0],
    [2, 0, 4],
    [3, 0, 9],
    [4, 0, 13],
  ];
  rack = put(put(rack, 9, 0, 6, narrow), 8, 0, 6, narrow);
  expect(row(rack)).toEqual([
    [1, 2, 8, 9],
    [3, 4],
  ]);
});

test('pressed beside another tile it stands on that side of it', () => {
  const rack = flow([[1, 2, 3], [9]], wide);
  expect(row(beside(rack, 9, 2, 'left', wide))).toEqual([[1, 9, 2, 3]]);
  expect(row(beside(rack, 9, 2, 'right', wide))).toEqual([[1, 2, 9, 3]]);
  expect(row(beside(rack, 9, 1, 'left', wide))).toEqual([[9, 1, 2, 3]]);
  const full = flow([[0, 1, 2, 3, 4, 5, 6, 7], [9]], narrow);
  expect(row(beside(full, 9, 4, 'left', narrow))).toEqual([
    [0, 1, 2, 3, 9, 5, 6, 7],
  ]);
});

test('the arrow keys carry a tile through a group and out on the other side', () => {
  let rack: Rack = [
    [9, 0, 0],
    [1, 0, 8],
    [2, 0, 12],
    [3, 0, 24],
  ];
  const seen = [row(rack)];
  for (let i = 0; i < 12; i++) {
    const next = step(rack, 9, 1, wide);
    if (next === rack) break;
    rack = next;
    seen.push(row(rack));
  }
  expect(seen).toEqual([
    [[9], [1, 2], [3]],
    [[9, 1, 2], [3]],
    [[1, 9, 2], [3]],
    [[1, 2, 9], [3]],
    [[1, 2], [9], [3]],
    [
      [1, 2],
      [9, 3],
    ],
    [
      [1, 2],
      [3, 9],
    ],
    [[1, 2], [3], [9]],
  ]);
  for (let i = 0; i < 12; i++) rack = step(rack, 9, -1, wide);
  expect(row(rack)).toEqual([[9], [1, 2], [3]]);
});

test('on a phone fifteen tiles stand in two rows with their groups apart', () => {
  const tiles = Array.from({ length: 15 }, (_, i) => i);
  const cut = (...sizes: number[]) => {
    let at = 0;
    return sizes.map((size) => tiles.slice(at, (at += size)));
  };
  for (const sizes of [
    [4, 4, 3, 3, 1],
    [3, 3, 4, 4, 1],
    [3, 3, 3, 5, 1],
    [2, 2, 2, 2, 2, 2, 2, 1],
  ]) {
    const groups = cut(...sizes);
    const rack = flow(groups, narrow);
    check(rack, tiles, narrow);
    expect(
      groupsOf(rack).sort((a, b) => a[0]! - b[0]!),
      sizes.join(),
    ).toEqual(groups);
  }
  // Whole groups of 5, 5, 4 and 1 fit no two rows of eight: one runs on below, the rest stay apart.
  expect(groupsOf(flow(cut(5, 5, 4, 1), narrow)).map((g) => g.length)).toEqual([
    5, 3, 2, 4, 1,
  ]);
  // Turned on its side and back, the rack is as it was; only the look changes.
  const long = flow(cut(5, 6, 4), wide);
  check(fit(long, narrow), tiles, narrow);
  expect(fit(long, wide)).toBe(long);
});

test('a full row changes places instead of losing a tile', () => {
  const upper = [0, 1, 2, 3, 4, 5, 6, 7];
  let rack = flow([upper, [10, 11]], narrow);
  expect(row(rack)[0]).toHaveLength(8);
  rack = put(rack, 10, 0, 8, narrow);
  check(rack, [...upper, 10, 11], narrow);
  expect(row(rack).flat()).toContain(10);
  expect(row(rack, 1).flat()).toContain(2);
});

test('a new tile comes to the end and leaves the arrangement alone', () => {
  const rack = flow(
    [
      [1, 2, 3],
      [4, 5],
    ],
    wide,
  );
  const next = add(rack, 6, wide);
  for (const item of rack) expect(next).toContainEqual(item);
  expect(groupsOf(next)).toContainEqual([6]);
});

test('racks are kept by the tiles on them', () => {
  const hand = Array.from({ length: 14 }, (_, i) => i);
  const rack = put(flow([hand], wide), 3, 1, 30, wide);
  expect(recall(hand)).toBeNull();
  keep(rack);
  expect(recall(hand)).toEqual(rack);
  // One drawn and one thrown while the page was away.
  expect(recall([...hand.slice(1), 77])).toEqual(rack);
  const other = Array.from({ length: 14 }, (_, i) => i + 40);
  expect(recall(other)).toBeNull();
  keep(flow([other], wide));
  expect(recall(hand)).toEqual(rack);
  forget(hand);
  expect(recall(hand)).toBeNull();
  expect(recall(other)).not.toBeNull();
  localStorage.setItem('masa-okey-racks', '[[["x",9,1]],5]');
  expect(recall(hand)).toBeNull();
});

/* Vitest runs in Node, which has no storage of its own. */
beforeEach(() => {
  const items = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => items.set(key, value),
    },
  });
});
afterEach(() => Reflect.deleteProperty(globalThis, 'localStorage'));
