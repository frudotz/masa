import { it, expect } from 'vitest';
import {
  act,
  position,
  player,
  wild,
  row,
  meld,
  names,
  spectator,
} from './okey.test-helper';
import {
  chooseAction,
  legalActions,
  okey101 as game,
  tiles,
  validMeld,
  okeyFace,
  playsAs,
  points,
} from './index';
import type { Okey101State as State, Meld, Okey101Action } from './index';
const refuse = (s: State, x: unknown, actor = 'A') => {
  expect(game.validate(s, x, { actor }).ok).toBe(false);
  expect(game.decide(s, x as Okey101Action, { actor }, null).ok).toBe(false);
};
const lay = (...melds: Meld[]) => ({ type: 'lay', melds });
const add = (tile: number, face = tile, row = 0) => ({
  type: 'add',
  tile,
  face,
  row,
});
const swap = (tile: number, joker = wild) => ({
  type: 'swap',
  tile,
  joker,
  row: 0,
});
const discard = (tile: number) => ({ type: 'discard', tile });
const take = (...moves: unknown[]) => ({ type: 'take', moves });
const pairs = [0, 1, 2, 3, 4, 5].map((t) => meld([t, t + 52]));
// 36 + 30 + 35 = 101.
const opening = [meld([10, 11, 12]), meld([9, 22, 35]), meld([4, 5, 6, 7, 8])];
const ids = (ms: Meld[]) => ms.flatMap((m) => m.tiles);
it('deals, skips a false indicator, and forces the starter to discard', () => {
  const order = [...tiles];
  [order[85], order[105]] = [105, 85];
  const s = game.create({ players: names, first: 2 }, order);
  expect(s.table).toMatchObject({
    indicator: 86,
    stock: 20,
    sizes: [21, 21, 22, 21],
    turn: 2,
  });
  expect(s.stock[0]).toBe(105);
  expect(
    legalActions(game.project(s, player(2))).every((a) => a.type === 'discard'),
  ).toBe(true);
  refuse(s, { type: 'draw' }, 'C');
  refuse(s, discard(42));
  refuse(s, { type: 'deal' });
  const next = act(s, discard(42));
  expect(next.table.turn).toBe(3);
  const drew = act(next, { type: 'draw' });
  expect(drew.hands[3]).toContain(105);
  refuse(drew, { type: 'draw' }, 'D');
  expect(okeyFace(64)).toBe(0);
  expect(playsAs(104, wild)).toBe(wild);
  expect(playsAs(99, wild)).toBeNull();
});
it('rejects malformed deals, facts and intents', () => {
  for (const players of [names.slice(1), ['A', ...names.slice(0, 3)]])
    expect(() => game.create({ players }, tiles)).toThrow();
  for (const hands of [0, 1.1, 101])
    expect(() => game.create({ players: names, hands }, tiles)).toThrow();
  expect(() =>
    game.create({ players: names }, [1, ...tiles.slice(1)]),
  ).toThrow();
  const s = position([0, 1, 2, 3], 'sets');
  for (const x of [
    null,
    {},
    [],
    { type: 'show' },
    discard(-0),
    discard(106),
    discard(1.1),
    discard(5),
    { ...discard(1), secret: 1 },
    lay(),
    lay(meld([0, 1, 1])),
    lay(meld([0, 1, 2]), meld([1, 2, 3])),
    lay(meld([0, 1, 2], [1, 2, 3])),
    lay(meld([0, 1, 2, 3])),
    { type: 'lay', melds: [null] },
    take(),
    take(discard(0)),
    add(0, 0, 99),
    swap(0),
    { type: 'resign', tile: 1 },
  ])
    refuse(s, x);
  refuse(s, discard(0), 'unknown');
  expect(
    game.decide(s, { type: 'discard', tile: 0 }, { actor: 'A' }, tiles).ok,
  ).toBe(false);
  expect(act(s, { type: 'resign' }, 2).table.end?.winners).toEqual([0, 1, 3]);
  expect(chooseAction(game.project(s, spectator))).toBeNull();
});
it('requires ordered runs without wrap, distinct group colours, identical pairs and matching substitutions', () => {
  for (const m of [
    meld([11, 12, 0]),
    meld([12, 13, 14]),
    meld([0, 13, 52]),
    meld([1, 14]),
    meld([104, 9, 10], [8, 9, 10]),
    meld([0, 1, 3]),
  ])
    expect(validMeld(m, wild)).toBe(false);
  for (const m of [
    meld([104, 105], [wild, wild]),
    meld([0, wild], [0, 0]),
    meld([104, 48, 49], [47, 48, 49]),
    meld([0, 13, 26, 39]),
    meld([0, wild, 99], [0, 1, 2]),
    meld([...tiles.slice(0, 13)]),
  ])
    expect(validMeld(m, wild)).toBe(true);
});
it('opens exactly at 101 and permits adding to own and other rows on that turn', () => {
  expect(opening.reduce((s, m) => s + points(m), 0)).toBe(101);
  const s = position([...ids(opening), 3, 19, 50], null, [row([16, 17, 18])]);
  refuse(s, add(19));
  refuse(s, lay(...opening.slice(1)));
  const opened = act(s, lay(...opening));
  expect(opened.table.modes[0]).toBe('sets');
  const next = act(act(opened, add(19)), add(3, 3, 3));
  expect(next.hands[0]).toEqual([50]);
  refuse(next, add(50));
  expect(act(next, discard(50)).table.result?.direct).toBe(false);
});
it('rejects 100 except a complete layout, then requires the final discard', () => {
  const low = [meld([10, 11, 12]), meld([9, 22, 35]), meld([6, 7, 8, 61])];
  expect(low.reduce((s, m) => s + points(m), 0)).toBe(100);
  refuse(position([...ids(low), 3, 4]), lay(...low));
  const s = act(position([...ids(low), wild]), lay(...low));
  expect(s.table.mustDiscard).toBe(true);
  expect(act(s, discard(wild)).table.scores).toEqual([-404, 808, 808, 808]);
});
it('opens five pairs, never mixes, can add and lay another pair but cannot lay runs', () => {
  const s = position([...ids(pairs), 13, 14, 15, 20, 40], null, [
    row([17, 18, 19]),
  ]);
  refuse(s, lay(...pairs.slice(0, 4)));
  refuse(s, lay(...pairs, meld([13, 14, 15])));
  const open = act(s, lay(...pairs.slice(0, 5)));
  refuse(open, lay(meld([13, 14, 15])));
  const next = act(act(open, lay(pairs[5]!)), add(20));
  expect(next.table.modes[0]).toBe('pairs');
  refuse(position([0, 52, 3], 'sets'), lay(pairs[0]!));
  act(position([0, 52, 3], 'sets', [row([1, 53])]), lay(pairs[0]!));
});
it('takes only the left top with its immediate use, including a compound extension', () => {
  const s = position([3, 9], 'sets', [row([0, 1, 2])], 4);
  refuse(s, take(add(3)));
  refuse(s, take(add(4)));
  refuse(s, discard(3));
  const next = act(s, take(add(3), add(4)));
  expect(next.table.discards[3]).toEqual([]);
  expect(next.hands[0]).toEqual([9]);
  expect(act(next, discard(9)).table.result?.winner).toBe(0);
  const closed = position([...ids(opening).slice(1), 42], null, [], 10);
  act(closed, take(lay(...opening)));
});
it('swaps an exact replacement after opening, including pairs and completed groups', () => {
  const run = row([0, wild, 2], [0, 1, 2]);
  refuse(position([1, 3], null, [run]), swap(1));
  const s = position([1, 3], 'sets', [run]);
  refuse(s, swap(3));
  const next = act(s, swap(1));
  expect(next.hands[0]).toContain(wild);
  expect(act(act(next, add(3)), discard(wild)).table.scores[0]).toBe(-202);
  act(position([52, 3], 'pairs', [row([0, wild], [0, 0])]), swap(52));
  const group = position([26, 39, 1], 'sets', [
    row([0, 13, wild], [0, 13, 26]),
  ]);
  refuse(group, swap(26));
  act(act(group, add(26)), swap(39));
});
it.each([
  [false, false, 1],
  [true, false, 2],
  [false, true, 2],
  [true, true, 4],
] as const)('scores pairs=%s wild=%s', (pair, joker, factor) => {
  const t = joker ? wild : 2;
  const s = position([t]);
  const hands = [[t], [104, 99], [4], [5]];
  const over = act(
    {
      ...s,
      hands,
      stock: tiles.filter((i) => i !== 46 && !hands.flat().includes(i)),
      table: {
        ...s.table,
        stock: 100,
        handLimit: 1,
        modes: [pair ? 'pairs' : 'sets', 'sets', 'pairs', null],
        fines: [0, 101, 0, 0],
      },
    },
    discard(t),
  );
  expect(over.table.scores).toEqual([
    -101 * factor,
    9 * factor + 202,
    10 * factor,
    202 * factor,
  ]);
  expect(game.result(over)?.winners).toEqual(['A']);
  refuse(over, { type: 'deal' });
});
it('fines wild and playable discards even before opening, but not a replacement or final discard', () => {
  const rows = [row([0, wild, 2], [0, 1, 2])];
  const s = position([1, 3, 99], null, rows);
  for (const t of [3, 99]) expect(act(s, discard(t)).table.fines[0]).toBe(101);
  expect(act(s, discard(1)).table.fines[0]).toBe(0);
  expect(chooseAction(game.project(s, player(0)))).toEqual(discard(1));
  expect(act(position([3], 'sets', rows), discard(3)).table.fines[0]).toBe(0);
});
it('scores after the final draw and discard and rotates only on a fresh deal', () => {
  let s = game.create({ players: names }, tiles);
  while (s.stock.length) {
    if (s.table.phase === 'draw') s = act(s, { type: 'draw' });
    else s = act(s, discard(s.hands[s.table.turn]![0]!));
  }
  expect(s.table.phase).toBe('discard');
  const over = act(s, discard(s.hands[s.table.turn]![0]!));
  expect(over.table.result?.reason).toBe('exhausted');
  expect(over.table.scores).toEqual(over.table.fines.map((f) => 202 + f));
  for (const facts of [null, tiles.slice(1)])
    expect(game.decide(over, { type: 'deal' }, { actor: 'A' }, facts).ok).toBe(
      false,
    );
  const next = act(over, { type: 'deal' }, 3);
  expect(next.table).toMatchObject({
    first: 1,
    hand: 2,
    scores: over.table.scores,
    fines: [0, 0, 0, 0],
  });
});
it('voids a fourth pair opening and replays the hand', () => {
  const s = position([...ids(pairs), 11]);
  const over = act(
    { ...s, table: { ...s.table, modes: [null, 'pairs', 'pairs', 'pairs'] } },
    lay(...pairs),
  );
  expect(over.table.result?.reason).toBe('all-pairs');
  expect(act(over, { type: 'deal' }).table).toMatchObject({
    hand: 1,
    first: 0,
    scores: [0, 0, 0, 0],
  });
});
it('lets a bot open with a discard, lay off and throw the last tile', () => {
  const start = position(
    [...ids(opening).slice(1), 19, 42],
    null,
    [row([16, 17, 18])],
    10,
  );
  const bot = (state: State) =>
    act(state, chooseAction(game.project(state, player(0))));
  const opened = bot(start);
  expect(opened.table.modes[0]).toBe('sets');
  const added = bot(opened);
  expect(added.hands[0]).toHaveLength(1);
  expect(bot(added).table.result?.winner).toBe(0);
});
it('uses a replacement as the final play to finish with the joker', () => {
  const s = position([1], 'sets', [row([0, wild, 2], [0, 1, 2])]);
  expect(chooseAction(game.project(s, player(0)))).toEqual(swap(1));
  expect(act(act(s, swap(1)), discard(wild)).table.result?.okey).toBe(true);
});
it('uses fixed thresholds after other openings, regardless of earlier scores', () => {
  const s = position([...ids(opening), 42, 50], null, [
    row([13, 14, 15, 16, 17, 18, 19, 20, 21, 22 + 52, 23, 24, 25]),
  ]);
  const next = act(s, lay(...opening));
  expect(next.table.modes[0]).toBe('sets');
});

it.each(['no', 'yes'] as const)(
  'rising openings %s: sets beat the previous total',
  (rising) => {
    const base = position([...ids(opening), 0, 1]);
    const state: State = {
      ...base,
      table: {
        ...base.table,
        options: { form: 'solo', hands: 9, rising },
        ...(rising === 'yes' ? { openings: { sets: 101, pairs: 5 } } : {}),
      },
    };
    const opened = act(state, lay(...opening));
    expect(opened.table.openings).toEqual(
      rising === 'yes' ? { sets: 102, pairs: 5 } : undefined,
    );
    // The next player has the same 101 points and a spare tile even after opening.
    const same = opening.map(({ tiles, faces }) =>
      meld(
        tiles.map((tile) => tile + 52),
        faces,
      ),
    );
    const later = position([...ids(same), 86, 90], null, [
      ...opened.table.rows,
    ]);
    const next = {
      ...later,
      table: {
        ...later.table,
        ...('openings' in opened.table
          ? { openings: opened.table.openings! }
          : {}),
      },
    };
    expect(game.validate(next, lay(...same), { actor: 'A' }).ok).toBe(
      rising === 'no',
    );
    if (rising === 'yes') {
      const almost = position([...ids(same), 90], null, [...opened.table.rows]);
      const lowFinish = {
        ...almost,
        table: { ...almost.table, openings: { sets: 102, pairs: 5 } },
      };
      refuse(lowFinish, lay(...same));
      // 36 + 36 + 30 = 102, exactly the new minimum.
      const higher = [same[0]!, meld([24, 37, 50]), meld([55, 56, 57, 58, 59])];
      const possible = position([...ids(higher), 86, 90], null, [
        ...opened.table.rows,
      ]);
      const good = {
        ...possible,
        table: { ...possible.table, openings: { sets: 102, pairs: 5 } },
      };
      expect(act(good, lay(...higher)).table.openings?.sets).toBe(103);
    }
  },
);

it('raises pairs separately, ignores later lays and resets on the next hand', () => {
  const base = position([...ids(pairs), 7, 8]);
  const state: State = {
    ...base,
    table: {
      ...base.table,
      options: { form: 'solo', hands: 9, rising: 'yes' },
      openings: { sets: 101, pairs: 5 },
    },
  };
  const open = act(state, lay(...pairs.slice(0, 5)));
  expect(open.table.openings).toEqual({ sets: 101, pairs: 6 });
  const later = position([...ids(pairs), 7, 8]);
  const closed = {
    ...later,
    table: { ...later.table, openings: open.table.openings! },
  };
  refuse(closed, lay(...pairs.slice(0, 5)));
  expect(chooseAction(game.project(closed, player(0)))).toEqual(lay(...pairs));
  const more = act(open, lay(pairs[5]!));
  expect(more.table.openings).toEqual(open.table.openings);
  const redealt = act(
    { ...more, table: { ...more.table, phase: 'over' } },
    { type: 'deal' },
  );
  expect(redealt.table.openings).toEqual({ sets: 101, pairs: 5 });
});

it('offers the higher opening when a complete layout misses the rising minimum', () => {
  // Covering 21 tiles earns 111. Leaving two loose earns 119 instead.
  const base = position([
    ...[0, 1, wild, 11, 24, 37, 12],
    ...[15, 16, 17, 18, 19, 20],
    ...[27, 28, 29, 30, 31, 32],
    ...[40, 41, 42],
  ]);
  const state: State = {
    ...base,
    table: {
      ...base.table,
      options: { form: 'solo', rising: 'yes', hands: 9 },
      openings: { sets: 115, pairs: 5 },
    },
  };
  const move = chooseAction(game.project(state, player(0)));
  expect(move?.type).toBe('lay');
  const next = act(state, move);
  expect(next.table.openings?.sets).toBe(120);
  expect(next.hands[0]).toHaveLength(2);
});

it('fines a false joker that can complete an ambiguous three-colour group', () => {
  const group = row([8, 21, wild], [8, 21, 34]);
  const state = position([105, 2], null, [group]);
  expect(act(state, discard(105)).table.fines[0]).toBe(101);
});
