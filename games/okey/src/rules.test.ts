import { expect, it } from 'vitest';
import {
  act,
  id,
  names,
  player,
  position,
  run,
  spectator,
} from './okey.test-helper';
import {
  chooseAction,
  handLimit,
  isFalseJoker,
  isPair,
  isSet,
  legalActions,
  okey as game,
  okeyFace,
  playsAs,
  tiles,
  turnLimit,
} from './index';
import type { OkeyState } from './index';

// Indicator black 8, so black 9 is wild and the false jokers count as black 9.
const wildFace = okeyFace(id('black', 8));
const wild = id('black', 9);
const groups = (number: number) => [
  id('red', number),
  id('yellow', number),
  id('blue', number),
];
// Fourteen tiles in sets and one loose tile.
const sets = [
  run('red', 1, 4),
  run('yellow', 5, 8),
  groups(10),
  [id('red', 12), id('yellow', 12), id('blue', 12)],
];
const loose = id('black', 2);
const pairs = [1, 2, 3, 4, 5, 6, 7].map((n) => [id('red', n), id('red', n, 1)]);
const finish = (tile: number, layout: number[][]) => ({
  type: 'finish',
  tile,
  sets: layout,
});
const refused = (state: OkeyState, input: unknown, seat = state.table.turn) =>
  expect(game.validate(state, input, { actor: names[seat]! }).ok).toBe(false);

it('deals 15 to the starter, 14 to the others, and turns a numbered tile', () => {
  // 105 is a false joker: it is passed over and stays in the pile.
  const order = [...tiles];
  [order[57], order[105]] = [order[105]!, order[57]!];
  const state = game.create({ players: names, first: 2 }, order);
  expect(state.table.sizes).toEqual([14, 14, 15, 14]);
  expect(state.table.indicator).toBe(58);
  expect(state.stock[0]).toBe(105);
  expect(state.table.stock).toBe(106 - 57 - 1);
  expect(state.table.turn).toBe(2);
  expect(state.table.scores).toEqual([20, 20, 20, 20]);
});

it('needs exactly four distinct players and a full shuffle', () => {
  for (const players of [
    names.slice(0, 3),
    [...names, 'E'],
    ['A', 'A', 'B', 'C'],
  ])
    expect(() => game.create({ players }, tiles)).toThrow();
  expect(() => game.create({ players: names }, tiles.slice(1))).toThrow();
  expect(() => game.create({ players: names, points: 0 }, tiles)).toThrow();
});

it('makes the next number the okey, with 13 turning to 1', () => {
  expect(okeyFace(id('red', 13))).toBe(id('red', 1));
  expect(okeyFace(id('blue', 4, 1))).toBe(id('blue', 5));
  expect(playsAs(id('black', 9, 1), wildFace)).toBeNull();
  expect(isFalseJoker(104)).toBe(true);
  expect(playsAs(104, wildFace)).toBe(wildFace);
});

it.each<[string, number[], boolean]>([
  ['a run', run('red', 3, 5), true],
  ['12-13-1', [id('red', 12), id('red', 13), id('red', 1)], true],
  ['13-1-2', [id('red', 13), id('red', 1), id('red', 2)], false],
  ['a mixed colour run', [id('red', 3), id('red', 4), id('blue', 5)], false],
  ['two tiles', run('red', 3, 4), false],
  ['thirteen in a row', run('red', 1, 13), true],
  ['2 up to 1', [...run('red', 2, 13), id('red', 1)], true],
  ['1 at both ends', [...run('red', 1, 13), id('red', 1, 1)], false],
  ['a group of three', groups(7), true],
  ['a group of four', [...groups(7), id('black', 7)], true],
  ['a repeated colour', [...groups(7), id('red', 7, 1)], false],
  ['a wild in a gap', [id('red', 3), wild, id('red', 5)], true],
  ['a wild after 13', [id('red', 12), id('red', 13), wild], true],
  ['two wilds', [id('red', 7), wild, id('black', 9, 1)], true],
  ['a wild in a group', [id('red', 7), id('blue', 7), wild], true],
  ['a false joker as itself', [104, id('black', 10), id('black', 11)], true],
  ['a false joker elsewhere', [id('red', 3), 104, id('red', 5)], false],
])('%s', (_, set, ok) => expect(isSet(set, wildFace)).toBe(ok));

it('pairs identical tiles, with the okey standing in for anything', () => {
  expect(isPair([id('red', 3), id('red', 3, 1)], wildFace)).toBe(true);
  expect(isPair([id('red', 3), id('yellow', 3)], wildFace)).toBe(false);
  expect(isPair([104, 105], wildFace)).toBe(true);
  expect(isPair([wild, id('red', 3)], wildFace)).toBe(true);
  expect(isPair([wild, id('black', 9, 1)], wildFace)).toBe(true);
});

it.each([
  ['sets', sets, loose, 2, false, false],
  ['seven pairs', pairs, loose, 4, true, false],
  ['sets, discarding the okey', sets, wild, 4, false, true],
  ['seven pairs, discarding the okey', pairs, wild, 8, true, true],
])('scores %s', (_, layout, tile, points, paired, doubled) => {
  const state = position({ hands: [[...layout.flat(), tile]] });
  const offered = legalActions(game.project(state, player(0)));
  expect(offered).toContainEqual(
    expect.objectContaining({ type: 'finish', tile }),
  );
  const next = act(state, finish(tile, layout));
  expect(next.table.result).toMatchObject({
    reason: 'finish',
    winner: 0,
    points,
    pairs: paired,
    okey: doubled,
  });
  expect(next.table.scores).toEqual([
    20,
    20 - points,
    20 - points,
    20 - points,
  ]);
  expect(next.table.phase).toBe('over');
  expect(game.result(next)).toBeNull();
});

it('treats a discarded false joker as an ordinary tile', () => {
  const state = position({ hands: [[...sets.flat(), 104]] });
  expect(act(state, finish(104, sets)).table.result!.points).toBe(2);
});

it('checks the tiles actually laid out', () => {
  const hand = [...sets.flat(), loose];
  const state = position({ hands: [hand] });
  const [first, second, ...others] = sets;
  refused(state, finish(loose, [first!, second!]));
  refused(state, finish(sets[0]![0]!, sets));
  refused(state, finish(loose, [...sets, []]));
  refused(state, finish(loose, [...sets, [first![0]!]]));
  // The right tiles, wrongly grouped.
  refused(state, finish(loose, [[...first!, ...second!], ...others]));
  refused(state, finish(loose, [...pairs]));
  refused(state, { ...finish(loose, sets), extra: 1 });
  refused(state, { type: 'finish', tile: loose });
  refused(state, finish(loose, sets), 1);
  // Seven pairs may not be mixed with runs.
  const mixed = [run('red', 1, 4), ...pairs.slice(4), ...pairs.slice(4)];
  refused(state, finish(loose, mixed));
});

it('takes only the left neighbour discard and draws from the pile', () => {
  const state = position({
    hands: [sets.flat()],
    discards: [[id('black', 3)], [id('black', 4)], [], [id('black', 5)]],
    phase: 'draw',
  });
  const took = act(state, { type: 'take' });
  expect(took.hands[0]).toContain(id('black', 5));
  expect(took.table.taken[0]).toEqual([id('black', 5)]);
  expect(took.table.discards[3]).toEqual([]);
  refused(took, { type: 'draw' });
  const drew = act(state, { type: 'draw' });
  expect(drew.hands[0]).toContain(state.stock[0]);
  const thrown = act(drew, { type: 'discard', tile: id('red', 1) });
  expect(thrown.table.turn).toBe(1);
  expect(thrown.table.discards[0]!.at(-1)).toBe(id('red', 1));
  refused(state, { type: 'discard', tile: id('red', 1) });
  refused(state, { type: 'pass' });
  refused(state, { type: 'take' }, 1);
  refused(state, { type: 'deal' });
});

it('ends the hand without points when the pile is gone and nobody takes', () => {
  const state = position({
    hands: [sets.flat()],
    discards: [[], [], [], [id('black', 5)]],
    stock: 0,
    phase: 'draw',
  });
  expect(
    legalActions(game.project(state, player(0))).map((a) => a.type),
  ).toEqual(['pass', 'take']);
  refused(state, { type: 'draw' });
  expect(act(state, { type: 'take' }).table.phase).toBe('discard');
  const over = act(state, { type: 'pass' });
  expect(over.table.result).toMatchObject({
    reason: 'exhausted',
    winner: null,
  });
  expect(over.table.scores).toEqual([20, 20, 20, 20]);
});

it('deals the next hand one seat on and keeps the score', () => {
  const state = position({ hands: [[...sets.flat(), loose]] });
  const over = act(state, finish(loose, sets));
  expect(legalActions(game.project(over, player(2)))).toEqual([
    { type: 'deal' },
  ]);
  expect(legalActions(game.project(over, spectator))).toEqual([]);
  refused(over, { type: 'draw' });
  const next = act(over, { type: 'deal' }, 2);
  expect(next.table).toMatchObject({
    hand: 2,
    first: 1,
    turn: 1,
    turns: 0,
    sizes: [14, 15, 14, 14],
    scores: [20, 18, 18, 18],
    result: null,
  });
});

it('shows the indicator once, in the first turn, for one point', () => {
  const twin = id('black', 8, 1);
  const hand = [twin, ...run('red', 1, 13)];
  const state = position({ hands: [[...hand, loose]], turns: 0 });
  const shown = act(state, { type: 'show' });
  expect(shown.table).toMatchObject({ shown: 0, scores: [20, 19, 19, 19] });
  refused(shown, { type: 'show' });
  // Not after the first discard, and not after receiving a tile.
  refused(position({ hands: [[...hand, loose]], turns: 4 }), { type: 'show' });
  const later = position({ hands: [hand], turns: 1, phase: 'draw' });
  expect(act(later, { type: 'show' }).table.shown).toBe(0);
  refused(act(later, { type: 'draw' }), { type: 'show' });
  refused(position({ hands: [[...run('red', 1, 13), loose, 104]], turns: 0 }), {
    type: 'show',
  });
});

it('ends the match when a score reaches zero and names the leader', () => {
  const state = position({ hands: [[...sets.flat(), loose]] });
  const last = {
    ...state,
    table: { ...state.table, scores: [6, 2, 9, 5] },
  };
  const over = act(last, finish(loose, sets));
  expect(over.table.end).toEqual({ reason: 'score', winners: [2] });
  expect(game.result(over)).toEqual({ winners: ['C'] });
  refused(over, { type: 'deal' });
  expect(legalActions(game.project(over, player(0)))).toEqual([]);
});

it('stops after the turn limit and the hand limit', () => {
  const state = position({ hands: [[...sets.flat(), loose]] });
  const slow = {
    ...state,
    table: { ...state.table, turns: turnLimit - 1, hand: handLimit },
  };
  const over = act(slow, { type: 'discard', tile: loose });
  expect(over.table.result!.reason).toBe('limit');
  expect(over.table.end).toEqual({
    reason: 'hand-limit',
    winners: [0, 1, 2, 3],
  });
});

it('lets anyone resign, who then cannot win', () => {
  const state = position({ hands: [[...sets.flat(), loose]] });
  const over = act(state, { type: 'resign' }, 2);
  expect(over.table.end).toEqual({ reason: 'resignation', winners: [0, 1, 3] });
});

it('rejects shuffles where none is due and bad ones where one is', () => {
  const state = position({ hands: [[...sets.flat(), loose]] });
  const context = { actor: 'A' };
  const action = { type: 'discard', tile: loose } as const;
  expect(game.decide(state, action, context, tiles).ok).toBe(false);
  const over = act(state, finish(loose, sets));
  for (const facts of [null, tiles.slice(1), [...tiles.slice(1), 1]])
    expect(game.decide(over, { type: 'deal' }, context, facts).ok).toBe(false);
});

it('never lets the bot throw the okey away, and it keeps six pairs', () => {
  const six = [...pairs.slice(0, 6).flat(), id('blue', 2), id('yellow', 9)];
  const state = position({ hands: [[...six, wild]] });
  // Six pairs, two singles and a wild: that is seven pairs.
  expect(chooseAction(game.project(state, player(0)))!.type).toBe('finish');
  const five = [
    ...pairs.slice(0, 5).flat(),
    ...[2, 6, 9, 12].map((n) => id('blue', n)),
    id('yellow', 13),
  ];
  const thrown = chooseAction(
    game.project(position({ hands: [five] }), player(0)),
  )!;
  expect(thrown.type).toBe('discard');
  if (thrown.type === 'discard')
    expect(pairs.slice(0, 5).flat()).not.toContain(thrown.tile);
});

it.each(['red', 'black', 'yellow', 'blue'] as const)(
  'colour doubling on a %s indicator multiplies each finish',
  (colour) => {
    const indicator = id(colour, 13);
    const lastWild = id(colour, 1, 1);
    const seven = [2, 3, 4, 5, 6, 7, 8].map((n) => [
      id('red', n),
      id('red', n, 1),
    ]);
    for (const [layout, tile, points] of [
      [sets, loose, 2],
      [seven, loose, 4],
      [sets, lastWild, 4],
      [seven, lastWild, 8],
    ] as const) {
      const base = position({ hands: [[...layout.flat(), tile]], indicator });
      for (const option of ['yes', 'no'] as const) {
        const state = {
          ...base,
          table: {
            ...base.table,
            options: { points: 20 as const, colour: option },
          },
        };
        const factor =
          option === 'yes' && (colour === 'red' || colour === 'black') ? 2 : 1;
        expect(act(state, finish(tile, layout)).table.result?.points).toBe(
          points * factor,
        );
      }
    }
  },
);

it('takes the winning discard even with an empty pile and keeps a wild otherwise', () => {
  const hand = sets.flat();
  const offered = hand.pop()!;
  const state = position({
    hands: [[...hand, loose]],
    discards: [[], [], [], [offered]],
    stock: 0,
    phase: 'draw',
  });
  const take = chooseAction(game.project(state, player(0)));
  expect(take).toEqual({ type: 'take' });
  const ready = act(state, take);
  const win = chooseAction(game.project(ready, player(0)));
  expect(act(ready, win).table.result?.winner).toBe(0);

  const scattered = position({
    hands: [[wild, 0, 2, 5, 7, 10, 13, 16, 19, 23, 26, 30, 34, 37, 41]],
  });
  const move = chooseAction(game.project(scattered, player(0)));
  expect(move?.type).toBe('discard');
  if (move?.type === 'discard') expect(move.tile).not.toBe(wild);
});
