import { expect, test } from 'vitest';
import {
  chooseAction,
  isOkey,
  needsShuffle,
  okey101,
  okeyFace,
  points,
  solve,
  tiles,
  validMeld,
} from '@masa/game-okey-101';
import type { Okey101State, Okey101View, Row } from '@masa/game-okey-101';
import { narrow, sortOut, together } from '../okey/rack';
import { spread, laid, type Cloth, type Lying } from './cloth';
import { fits, pairOf, readRack, setOf } from './read';
import { long, plan, taken, type Box } from './space';

/** The okey is the black 9 (47 and 99). Reds start at 0, yellows at 13, blues at 26, blacks at 39. */
const wild = 47;
const okeys = [47, 99] as const;
const faces = (group: readonly number[]) => setOf(group, wild)?.faces;

test('tiles side by side are read as the set that people mean', () => {
  expect(faces([3, 4, 5])).toEqual([3, 4, 5]);
  expect(faces([5, 4, 3])).toEqual([3, 4, 5]);
  expect(faces([4, 3, 5])).toEqual([3, 4, 5]);
  expect(faces([3, 4])).toBeUndefined();
  expect(faces([3, 4, 6])).toBeUndefined();
  // Never round the corner, and never from one colour into the next.
  expect(faces([11, 12, 0])).toBeUndefined();
  expect(faces([11, 12, 13])).toBeUndefined();
  // An okey counts where it stands.
  expect(faces([okeys[0], 4, 5])).toEqual([3, 4, 5]);
  expect(faces([4, 5, okeys[0]])).toEqual([4, 5, 6]);
  expect(faces([3, okeys[0], 5, okeys[1]])).toEqual([3, 4, 5, 6]);
  expect(faces([11, 12, okeys[0]])).toEqual([10, 11, 12]);
  expect(faces([okeys[0], okeys[1], 12])).toEqual([10, 11, 12]);
  // Three or four colours of one number.
  expect(faces([5, 18, 31])).toEqual([5, 18, 31]);
  expect(faces([5, 18, 31, 44])).toHaveLength(4);
  expect(faces([5, 57, 31])).toBeUndefined();
  expect(faces([5, okeys[0], 31])).toEqual([5, 18, 31]);
  // The false joker is the black 9 and nothing else.
  expect(faces([46, 104, 48])).toEqual([46, 47, 48]);
  expect(faces([5, 104, 7])).toBeUndefined();
  expect(pairOf([5, 57], wild)?.faces).toEqual([5, 5]);
  expect(pairOf([5, okeys[0]], wild)?.faces).toEqual([5, 5]);
  expect(pairOf([...okeys], wild)).not.toBeNull();
  expect(pairOf([5, 6], wild)).toBeNull();
});

test('sets that touch are taken apart, and loose tiles do not spoil them', () => {
  const read = readRack([[3, 4, 5, 8, 21, 34], [40], [20, 9, 10, 11]], wild);
  expect(read.sets.map((set) => set.tiles)).toEqual([
    [3, 4, 5],
    [8, 21, 34],
    [9, 10, 11],
  ]);
  expect(read.total).toBe(15 + 27 + 33);
  // Six in a row are one set, not two.
  expect(readRack([[3, 4, 5, 6, 7, 8]], wild).sets).toHaveLength(1);
  const pairs = readRack([[1, 53, 2, 54], [3, 55, 9], [30]], wild).pairs;
  expect(pairs.map((pair) => pair.tiles)).toEqual([
    [1, 53],
    [2, 54],
    [3, 55],
  ]);
});

const row = (list: number[], as = list.map((tile) => tile % 52)): Row => ({
  tiles: list,
  faces: as,
  owner: 1,
});
test('a tile shows every place on the table where it can go', () => {
  const rows = [
    row([3, 4, 5]),
    row([5, 18, 31]),
    row([20, 47, 22], [20, 21, 22]),
    row([60, 61]),
  ];
  const rack = {
    rows,
    hand: [2, 6, 21, 44, 99, 30],
    mode: 'sets',
    mustDiscard: false,
  } as const;
  const at = (tile: number, mode: 'sets' | null = 'sets') =>
    fits({ ...rack, mode }, tile, wild).map((fit) => [
      fit.row,
      fit.at,
      fit.move.type,
    ]);
  expect(at(2)).toEqual([[0, 'start', 'add']]);
  expect(at(6)).toEqual([[0, 'end', 'add']]);
  expect(at(21)).toEqual([[2, 1, 'swap']]);
  expect(at(44)).toEqual([[1, 'end', 'add']]);
  expect(at(30)).toEqual([]);
  expect(at(99)).toEqual([
    [0, 'start', 'add'],
    [0, 'end', 'add'],
    [1, 'end', 'add'],
    [2, 'start', 'add'],
    [2, 'end', 'add'],
  ]);
  // Before opening nothing may be added.
  expect(at(6, null)).toEqual([]);
});

/* ---- tables from whole matches ---- */

function dice(seed: number) {
  let state = seed;
  return (sides: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) | 0;
    return (state >>> 8) % sides;
  };
}
const names = ['a', 'b', 'c', 'd'];
/** Every state of some matches between bots. */
function* play(matches: number): Generator<Okey101State> {
  const roll = dice(101);
  const order = () => {
    const list = [...tiles];
    for (let i = list.length - 1; i > 0; i--) {
      const j = roll(i + 1);
      [list[i], list[j]] = [list[j]!, list[i]!];
    }
    return list;
  };
  for (let match = 0; match < matches; match++) {
    let state = okey101.create({ players: names, hands: 5 }, order());
    while (!state.table.end) {
      const actor = names[state.table.phase === 'over' ? 0 : state.table.turn]!;
      const view = okey101.project(state, { kind: 'player', playerId: actor });
      const action = chooseAction(view as Okey101View)!;
      const facts = needsShuffle(action) ? order() : null;
      const event = okey101.decide(state, action, { actor }, facts);
      if (!event.ok) throw new Error(event.code);
      state = okey101.reduce(state, event.value, 0);
      yield state;
    }
  }
}

test('what the sort button lays side by side is read back in full', () => {
  let racks = 0;
  for (const { table, hands } of play(3)) {
    const okey = okeyFace(table.indicator);
    for (const hand of hands) {
      if (hand.length < 3 || ++racks % 3) continue;
      for (const [units, shelves] of [
        [narrow, 3],
        [long, 2],
      ] as const)
        for (const mode of ['sets', 'pairs'] as const) {
          const { melds, rest, score } = solve(hand, okey, mode);
          const rack = sortOut(
            melds.map((meld) => meld.tiles),
            rest.map((tile) => [tile]),
            units,
            shelves,
          );
          const read = readRack(together(rack, units, shelves), okey);
          for (const meld of [...read.sets, ...read.pairs])
            expect(validMeld(meld, okey)).toBe(true);
          if (mode === 'sets')
            expect(read.total, JSON.stringify(rack)).toBeGreaterThanOrEqual(
              score,
            );
          else expect(read.pairs.length).toBeGreaterThanOrEqual(melds.length);
        }
    }
  }
  expect(racks).toBeGreaterThan(500);
});

const windows = [
  [1280, 800],
  [1920, 1080],
  [1024, 768],
  [390, 844],
  [390, 664],
  [360, 640],
  [320, 640],
  [820, 1180],
  [844, 390],
  [740, 360],
] as const;
const overlap = (a: Box, b: Box) =>
  Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.5 &&
  Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.5;

test.each(windows)('at %i by %i nothing lies on anything else', (W, H) => {
  const space = plan(W, H);
  const { cloth, core, pile, indicator } = space;
  const middle = { ...cloth, y: cloth.y + (cloth.h - core.h) / 2, h: core.h };
  const boxes: Record<string, Box | null> = {
    'menu and chat': taken,
    rack: space.rack,
    tools: space.tools,
    calls: space.calls,
    status: space.status,
    cloth: core.h ? null : cloth,
    'upper cloth': core.h ? { ...cloth, h: (cloth.h - core.h) / 2 } : null,
    'lower cloth': core.h
      ? { ...cloth, y: middle.y + core.h, h: (cloth.h - core.h) / 2 }
      : null,
    pile,
    indicator,
    slip: space.slip,
    name: space.name,
    far: space.far,
    left: space.sides?.[0] ?? null,
    right: space.sides?.[1] ?? null,
    ...Object.fromEntries(space.corners.map((box, i) => [`corner ${i}`, box])),
  };
  const all = Object.entries(boxes).filter(
    (item): item is [string, Box] => item[1] !== null,
  );
  for (const [name, box] of all) {
    const where = `${name} ${JSON.stringify(box)}`;
    expect(box.x, where).toBeGreaterThanOrEqual(-0.5);
    expect(box.y, where).toBeGreaterThanOrEqual(0);
    expect(box.w, where).toBeGreaterThan(20);
    expect(box.h, where).toBeGreaterThan(12);
    expect(box.x + box.w, where).toBeLessThanOrEqual(W + 0.5);
    expect(box.y + box.h, where).toBeLessThanOrEqual(H);
  }
  all.forEach(([a, one], i) => {
    for (const [b, two] of all.slice(i + 1))
      expect(overlap(one, two), `${a} and ${b}`).toBe(false);
  });
  // What this player touches is as large as a fingertip.
  for (const box of [space.corners[0], space.corners[3], pile])
    expect(Math.min(box.w, box.h)).toBeGreaterThanOrEqual(43.9);
  expect(space.tile * 1.46).toBeGreaterThanOrEqual(44);
});

test('all laid sets fit on the cloth in every state of whole matches', () => {
  const least = new Map<string, number[]>();
  for (const { table } of play(12)) {
    if (table.rows.length < 5) continue;
    for (const [W, H] of windows) {
      const space = plan(W, H);
      const cloth: Cloth = {
        width: space.cloth.w,
        height: space.cloth.h,
        wide: space.kind !== 'tall',
        core: space.core,
        head: space.head,
        largest: space.largest,
      };
      const me = table.turn;
      const sets = table.rows.map(({ tiles: { length }, owner }): Lying => [
        length,
        (owner - me + 4) % 4,
      ]);
      const { tile, spots, heads } = spread(sets, cloth);
      const boxes = sets.map(([length], i): Box => ({
        ...spots[i]!,
        w: length * tile,
        h: laid.height * tile,
      }));
      if (table.sizes[(me + 3) % 4])
        boxes.push(
          { ...heads.left, w: heads.left.width, h: cloth.head },
          { ...heads.right, w: heads.right.width, h: cloth.head },
        );
      if (cloth.core.h)
        boxes.push({
          x: (cloth.width - cloth.core.w) / 2,
          y: (cloth.height - cloth.core.h) / 2,
          ...cloth.core,
        });
      const say = `${W}x${H} ${JSON.stringify(sets)} at ${tile}`;
      boxes.forEach((box, i) => {
        if (
          box.x < -0.5 ||
          box.y < -0.5 ||
          box.x + box.w > cloth.width + 0.5 ||
          box.y + box.h > cloth.height + 0.5
        )
          throw new Error(`${say}: set ${i} lies off the cloth`);
        for (const other of boxes.slice(i + 1))
          if (overlap(box, other))
            throw new Error(`${say}: set ${i} is covered`);
      });
      const key = `${W}x${H}`;
      least.set(key, [...(least.get(key) ?? []), tile]);
    }
  }
  const small = Object.fromEntries(
    [...least].map(([key, list]) => {
      list.sort((a, b) => a - b);
      return [key, [list[0]!, list[Math.floor(list.length / 2)]!]];
    }),
  );
  if (process.env['MEASURE']) console.log(small);
  expect(small['390x844']![0]).toBeGreaterThanOrEqual(18);
  expect(small['844x390']![0]).toBeGreaterThanOrEqual(14);
  expect(small['1280x800']![0]).toBeGreaterThanOrEqual(22);
}, 60000);

test('okeys are told from the tiles that they stand for', () => {
  expect(okeys.every((tile) => isOkey(tile, wild))).toBe(true);
  expect(points({ tiles: [47, 4, 5], faces: [3, 4, 5] })).toBe(15);
});
