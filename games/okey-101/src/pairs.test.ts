import { expect, it } from 'vitest';
import { act, inventory, meld, names, player } from './okey.test-helper';
import { okey101 as game, openingsFor, tiles, winnersOf } from './index';
import type { Meld, Mode, Okey101State as State, Table } from './index';

/* Tile 46 is the indicator, so 47 and 99 are wild. Ids below 104 show the number id % 13 + 1. */
const rules = { form: 'pairs', hands: 9, rising: 'no' } as const;
function rig(
  own: readonly (readonly number[])[],
  modes: (Mode | null)[],
  change: Partial<Table> = {},
): State {
  const base = game.create({ players: names, options: rules }, tiles);
  const used = new Set([...own.flat(), 46]);
  const stock = tiles.filter((t) => !used.has(t));
  const state: State = {
    kind: 'full',
    hands: own,
    stock,
    table: {
      ...base.table,
      turns: 9,
      mustDiscard: false,
      indicator: 46,
      modes,
      sizes: own.map((h) => h.length),
      stock: stock.length,
      handLimit: 1,
      ...change,
    },
  };
  inventory(state);
  return state;
}
const throwLast = (state: State, tile: number) =>
  act(state, { type: 'discard', tile }, 0).table;

it('does not charge the finisher’s partner for the rack, only for throws', () => {
  // Seat 1 keeps red 10 and 11 (21). Seat 2 and 3 have not opened. Seat 2 threw a fine tile.
  const state = () =>
    rig([[0], [9, 10], [1, 2, 3], [14, 15]], ['sets', 'sets', null, null], {
      fines: [0, 0, 101, 0],
    });
  const paired = throwLast(state(), 0);
  expect(paired.result?.points).toEqual([-101, 21, 101, 202]);
  // Sides: -101 + 101 = 0 against 21 + 202 = 223.
  expect(paired.end?.winners).toEqual([0, 2]);
  const solo = throwLast(
    {
      ...state(),
      table: { ...state().table, options: { ...rules, form: 'solo' } },
    },
    0,
  );
  expect(solo.result?.points).toEqual([-101, 21, 303, 202]);
});

it('multiplies what the other side pays, and spares a partner holding a wild', () => {
  // A pairs opener goes out with the wild: factor 4. Seat 1 opened pairs and keeps red 10.
  const table = throwLast(
    rig([[47], [9], [99, 12], [14]], ['pairs', 'pairs', null, null]),
    47,
  );
  expect(table.result?.points).toEqual([-404, 80, 0, 808]);
  // -404 + 0 against 80 + 808.
  expect(table.scores).toEqual([-404, 80, 0, 808]);
  expect(table.end?.winners).toEqual([0, 2]);
});

it('adds the totals of partners, so one low score does not win', () => {
  const state = rig([[0], [9], [1], [14]], ['sets', 'sets', 'sets', 'sets'], {
    scores: [200, -300, 200, 500],
  });
  // Hand: -101, 10, 0, 2. Sides 99 + 200 = 299 and -290 + 502 = 212.
  const table = throwLast(state, 0);
  expect(table.scores).toEqual([99, -290, 200, 502]);
  expect(table.end?.winners).toEqual([1, 3]);
});

it('waives nothing when the middle runs out', () => {
  const state = rig([[0, 4], [9], [1], [14]], ['sets', 'sets', 'sets', null]);
  // The rest of the pile has been thrown already.
  const empty: State = {
    ...state,
    stock: [],
    table: {
      ...state.table,
      stock: 0,
      discards: state.table.discards.with(2, state.stock),
    },
  };
  const table = act(empty, { type: 'discard', tile: 0 }, 0).table;
  expect(table.result).toMatchObject({ reason: 'exhausted', winner: null });
  expect(table.result?.points.slice(1)).toEqual([10, 2, 202]);
});

it('names the leading side, both sides of an equal sum, and the side left after a resignation', () => {
  const paired = { options: rules };
  expect(winnersOf(paired, [-50, -300, 10, 500])).toEqual([0, 2]);
  expect(winnersOf(paired, [-50, 100, 250, 100])).toEqual([0, 1, 2, 3]);
  expect(winnersOf(paired, [0, 900, 0, 900], 0)).toEqual([1, 3]);
  expect(winnersOf(paired, [0, 900, 0, 900], 3)).toEqual([0, 2]);
  expect(winnersOf({}, [-50, -300, 10, 500])).toEqual([1]);
  const s = game.create({ players: names, options: rules }, tiles);
  expect(act(s, { type: 'resign' }, 2).table.end).toEqual({
    reason: 'resignation',
    winners: [1, 3],
  });
});

it('raises only the other side’s opening minimum', () => {
  // 36 + 33 + 33 = 102 points in three runs.
  const runs: Meld[] = [
    meld([10, 11, 12]),
    meld([22, 23, 24]),
    meld([35, 36, 37]),
  ];
  const rising = { ...rules, rising: 'yes' as const };
  const base = game.create({ players: names, options: rising }, tiles);
  expect(base.table.openings).toBeUndefined();
  expect(base.table.teamOpenings).toEqual([
    { sets: 101, pairs: 5 },
    { sets: 101, pairs: 5 },
  ]);
  const own = [...runs.flatMap((m) => m.tiles), 0, 1];
  const state = rig([own, [2], [3], [4]], [null, null, null, null], {
    options: rising,
    teamOpenings: base.table.teamOpenings!,
  });
  const opened = act(state, { type: 'lay', melds: runs }, 0).table;
  expect(opened.teamOpenings).toEqual([
    { sets: 101, pairs: 5 },
    { sets: 103, pairs: 5 },
  ]);
  expect([0, 1, 2, 3].map((i) => openingsFor(opened, i)?.sets)).toEqual([
    101, 103, 101, 103,
  ]);
  // The same 102 points: enough for the partner, not for an opponent.
  const copy = runs.map(({ tiles: t, faces }) =>
    meld(
      t.map((tile) => tile + 52),
      [...faces],
    ),
  );
  const mine = [...copy.flatMap((m) => m.tiles), 60, 61];
  for (const [turn, ok] of [
    [2, true],
    [1, false],
  ] as const) {
    const hands = [[0], [2], [3], [4]].with(turn, mine);
    const next = rig(hands, [null, null, null, null], {
      options: rising,
      turn,
      teamOpenings: opened.teamOpenings!,
    });
    expect(
      game.validate(next, { type: 'lay', melds: copy }, { actor: names[turn]! })
        .ok,
    ).toBe(ok);
  }
});

it('refuses forged forms and never shows a partner’s rack', () => {
  for (const options of [
    { ...rules, form: 'duo' },
    { ...rules, form: 2 },
    { form: 'pairs' },
    { ...rules, partners: true },
  ])
    expect(() =>
      game.create({ players: names, options: options as never }, tiles),
    ).toThrow('Invalid deal');
  const s = game.create({ players: names, options: rules }, tiles);
  const view = game.project(s, player(0));
  expect(view.hand).toEqual(s.hands[0]);
  expect(Object.keys(view).sort()).toEqual(['hand', 'kind', 'seat', 'table']);
});
