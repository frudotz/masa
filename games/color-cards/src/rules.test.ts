import { expect, it } from 'vitest';
import {
  act,
  ids,
  inventory,
  names,
  player,
  spectator,
} from './cards.test-helper';
import {
  cards,
  chooseAction,
  colorCards as game,
  colours,
  legalActions,
  points,
  symbols,
  turnLimit,
} from './index';
import type { CardState } from './index';

function position(
  hands: number[][],
  discard = [0],
  stock?: number[],
): CardState {
  const base = game.create({ players: names.slice(0, hands.length) }, ids);
  const top = discard.at(-1)!;
  const unused = ids.filter(
    (i) => !hands.flat().includes(i) && !discard.includes(i),
  );
  const state = {
    ...base,
    hands,
    discard,
    stock: stock ?? unused,
    table: {
      ...base.table,
      sizes: hands.map((h) => h.length),
      top,
      colour: cards[top]!.colour!,
    },
  };
  inventory(state);
  return state;
}
const play = (card: number) => ({ type: 'play', card });
const draw = { type: 'draw' },
  pass = { type: 'pass' },
  caught = { type: 'catch' },
  quit = { type: 'resign' };
const remove = { type: 'remove-seat', seat: 1 };
const four = { ...play(104), colour: 'blue' };
const refused = (s: CardState, input: unknown, seat = s.table.turn) =>
  expect(game.validate(s, input, { actor: names[seat]! }).ok).toBe(false);

it('has four symbol families and the exact rank counts', () => {
  expect(new Set(Object.values(symbols)).size).toBe(4);
  expect(ids).toEqual(Array.from({ length: 108 }, (_, i) => i));
  for (const c of colours) {
    const ranks = cards.filter((x) => x.colour === c).map((x) => x.rank);
    expect(ranks).toHaveLength(25);
    for (const rank of [
      0,
      1,
      2,
      3,
      4,
      5,
      6,
      7,
      8,
      9,
      'skip',
      'reverse',
      'draw-two',
    ])
      expect(ranks.filter((r) => r === rank)).toHaveLength(rank === 0 ? 1 : 2);
  }
  expect(cards.filter((c) => !c.colour).map((c) => c.rank)).toEqual([
    ...Array(4).fill('wild'),
    ...Array(4).fill('draw-four'),
  ]);
  expect(points([0, 17, 19, 21, 23, 100, 104])).toBe(169);
});

it('deals in rounds, burying action cards until the first number', () => {
  const players = names.slice(0, 2);
  const order = [
    ...ids.slice(0, 14),
    19,
    104,
    21,
    14,
    ...ids.filter((i) => i > 14 && ![19, 104, 21].includes(i)),
  ];
  const state = game.create({ players }, order);
  inventory(state);
  expect(state.hands[1]).toEqual([1, 3, 5, 7, 9, 11, 13]);
  expect(state.discard).toEqual([19, 104, 21, 14]);
  expect(state.table).toMatchObject({ top: 14, turn: 0, direction: 1 });
  for (const bad of [
    ids.slice(1),
    [1, ...ids.slice(1)],
    [108, ...ids.slice(1)],
  ])
    expect(() => game.create({ players }, bad)).toThrow();
  for (const bad of [['A'], ['A', 'A'], [...names, 'G']])
    expect(() => game.create({ players: bad }, ids)).toThrow();
});

it('matches rank, action or colour and applies skips and reversals', () => {
  const start = position([[25, 19, 21, 1, 26], [2], [3]]);
  expect(act(start, play(25)).table.colour).toBe('yellow');
  refused(start, play(26));
  expect(act(start, play(19)).table.turn).toBe(2);
  expect(act(start, play(21)).table).toMatchObject({ turn: 2, direction: -1 });
  expect(act(position([[44, 1], [2], [3]], [19]), play(44)).table.turn).toBe(2);
  expect(act(position([[21, 1], [2]]), play(21)).table.turn).toBe(0);
});

it('draws even with a match and offers only the new card or a pass', () => {
  const start = position([[1, 2], [26]]);
  const s = act(start, draw);
  expect(s.hands[0]).toEqual([1, 2, 3]);
  refused(s, draw);
  refused(s, play(1));
  expect(act(s, play(3)).table.turn).toBe(1);
  expect(act(s, pass).table.turn).toBe(1);
  const forced = act(position([ids.slice(1, 25), [25]]), draw);
  expect(legalActions(game.project(forced, player(0)))).toEqual([pass]);
  expect(game.project(forced, spectator).table.afterDraw).toBe(true);
});

it('refuses malformed, foreign and out-of-turn actions and keeps the four restriction private', () => {
  const s = position([[1, 100, 104], [2], [3]]);
  for (const input of [
    null,
    {},
    pass,
    caught,
    play(2),
    play(108),
    play(-1),
    play(1.5),
    play(100),
    { ...play(100), colour: 'grey' },
    { ...play(1), colour: 'blue' },
    { ...play(1), announce: true },
    { ...draw, card: 1 },
    four,
  ])
    refused(s, input);
  refused(s, draw, 1);
  expect(game.validate(s, four, { actor: 'A' })).toEqual({
    ok: false,
    code: 'illegal-action',
  });
  expect(
    legalActions(game.project(s, player(0))).filter(
      (a) => a.type === 'play' && a.card === 104,
    ),
  ).toEqual([]);
  expect(act(s, { ...play(100), colour: 'green' }).table.colour).toBe('green');
  const after = act(position([[25, 104], [23], [3]]), four);
  expect(after.table).toMatchObject({
    turn: 2,
    colour: 'blue',
    sizes: [1, 5, 1],
  });
  refused(after, play(23), 1);
  const two = act(position([[23, 1], [24], [3]]), play(23));
  expect(two.table).toMatchObject({ turn: 2, sizes: [1, 3, 1] });
  refused(two, play(24), 1);
});

it('takes only the first rival catch before the next decision', () => {
  const start = position([[1, 2], [3], [4]]);
  const s = act(start, play(1));
  refused(s, caught, 0);
  const next = act(s, caught, 2);
  expect(next.hands[0]).toEqual([2, 5, 6]);
  expect(next.table.turn).toBe(1);
  refused(next, caught, 1);
  refused(act(s, draw), caught, 2);
  refused(act(start, { ...play(1), announce: true }), caught, 1);
  expect(chooseAction(game.project(s, player(2)))).toEqual(caught);
  expect(chooseAction(game.project(s, spectator))).toBeNull();
});

it('refills across a penalty, excluding the new top, or passes with no stock', () => {
  const s = position(
    [[23, 2], ids.slice(5).filter((i) => i !== 23)],
    [4, 1, 0],
    [3],
  );
  expect(() => act(s, play(23))).toThrow('invalid-facts');
  expect(() => act(s, play(23), 0, ids.slice(1))).toThrow('invalid-facts');
  const next = act(s, play(23), 0, ids.toReversed());
  expect(next.discard).toEqual([23]);
  expect(next.stock).toEqual([1, 0]);
  expect(next.hands[1]!.slice(-2)).toEqual([3, 4]);
  expect(act(position([[1], ids.slice(2)]), draw).table).toMatchObject({
    turn: 1,
    afterDraw: false,
  });
});

it('scores the final forced draw and ends before the limit tie breaker', () => {
  const s = position([[23], [17, 100]]);
  const end = act(
    { ...s, table: { ...s.table, turns: turnLimit - 1 } },
    play(23),
  );
  expect(end.table.end).toEqual({ reason: 'empty', score: 61, winners: [0] });
  refused(end, draw);
  const atLimit = position([[1], [2], [3]]);
  const tied = act(
    {
      ...atLimit,
      table: { ...atLimit.table, turns: turnLimit - 1, afterDraw: true },
    },
    pass,
  );
  expect(game.result(tied)).toEqual({ winners: ['A', 'B'] });
  expect(tied.table.end?.reason).toBe('limit');
});

it('returns hands to the bottom, preserves another turn and requires certified guest removal', () => {
  const s = act(position([[1, 2], [3, 4], [5]]), draw);
  expect(() => act(s, remove)).toThrow('invalid-facts');
  refused(s, remove, 2);
  refused(s, { ...remove, seat: 0 });
  const next = act(s, remove, 0, { removed: 1 });
  expect(next.stock.slice(-2)).toEqual([3, 4]);
  expect(next.table.afterDraw).toBe(true);
  expect(act(next, pass).table.turn).toBe(2);
  refused(next, draw, 1);
  expect(game.result(act(next, quit))).toEqual({ winners: ['C'] });
  const two = position([[1], [2]]);
  refused(two, remove);
  expect(game.result(act(two, quit, 1))).toEqual({ winners: ['A'] });
  expect(act(s, quit).table).toMatchObject({ turn: 1, afterDraw: false });
});

it('checks a freshly drawn four against the chosen colour and the rest of the hand', () => {
  const base = position([[26, 1], [3]], [100]);
  const s = {
    ...base,
    stock: [104, ...base.stock.filter((i) => i !== 104)],
    table: { ...base.table, colour: 'yellow' as const },
  };
  const next = act(s, draw);
  refused(next, four);
  expect(legalActions(game.project(next, player(0)))).toEqual([pass]);
  const clear = act({ ...s, table: { ...s.table, colour: 'blue' } }, draw);
  expect(act(clear, four).table.sizes).toEqual([2, 5]);
});

it('applies the last four before scoring even when only one card can be drawn', () => {
  const s = position([[104], ids.slice(1).filter((i) => i !== 104)]);
  const next = act(s, four, 0, ids);
  expect(next.hands[1]!.at(-1)).toBe(0);
  expect(next.table.end).toEqual({
    reason: 'empty',
    winners: [0],
    score: points(s.hands[1]!),
  });
});

it('uses the post-play totals at the limit and ignores departed seats', () => {
  const s = act(position([[19, 1], [3], [5], [6]]), quit, 3);
  const next = act(
    { ...s, table: { ...s.table, turns: turnLimit - 1 } },
    play(19),
  );
  expect(next.table.end).toEqual({
    reason: 'limit',
    winners: [0],
    score: null,
  });
});

it('rotates only the first turn, keeping seat zero as dealer', () => {
  const players = names.slice(0, 3);
  const deal = game.create({ players }, ids);
  const next = game.create({ players, first: 2 }, ids);
  expect(next).toEqual({ ...deal, table: { ...deal.table, turn: 2 } });
  refused(next, draw, 0);
  refused(next, remove, 2);
  expect(game.validate(next, remove, { actor: players[0]! }).ok).toBe(true);
  for (const first of [-1, 0.5, 3])
    expect(() => game.create({ players, first }, ids)).toThrow();
});

it.each(['no', 'yes'] as const)('draw-two stacking %s', (stack) => {
  const base = position([
    [23, 1],
    [48, 104, 26],
    [2, 3],
  ]);
  const state: CardState = {
    ...base,
    table: { ...base.table, options: { stack } },
  };
  const first = act(state, { ...play(23), announce: true });
  if (stack === 'no') {
    expect(first.table).toMatchObject({ turn: 2, sizes: [1, 5, 2] });
    expect(first.table).not.toHaveProperty('pendingDraw');
    return;
  }
  expect(first.table).toMatchObject({
    pendingDraw: 2,
    turn: 1,
    sizes: [1, 3, 2],
  });
  refused(first, four);
  refused(first, pass);
  refused(first, play(26));
  expect(chooseAction(game.project(first, player(1)))).toEqual(play(48));
  const next = act(first, play(48));
  expect(next.table).toMatchObject({ pendingDraw: 4, turn: 2 });
  const paid = act(next, draw);
  expect(paid.table).toMatchObject({
    turn: 0,
    sizes: [1, 2, 6],
    afterDraw: false,
  });
  expect(paid.table).not.toHaveProperty('pendingDraw');

  const left = act(first, quit);
  expect(left.table).toMatchObject({ turn: 2, pendingDraw: 2 });
  const caughtFirst = act(act(state, play(23)), caught, 2);
  expect(caughtFirst.table).toMatchObject({
    turn: 1,
    pendingDraw: 2,
    sizes: [3, 3, 2],
  });
});

it('keeps the wild-four restriction and settles a finishing stack before scoring', () => {
  const base = position([[104, 26], [105], [106, 98]]);
  const state: CardState = {
    ...base,
    table: { ...base.table, options: { stack: 'yes' } },
  };
  const first = act(state, { ...four, announce: true });
  expect(first.table.pendingDraw).toBe(4);
  expect(act(first, draw).table.sizes).toEqual([1, 5, 2]);
  const blocked = { ...first, table: { ...first.table, turn: 2 } };
  refused(blocked, play(98));
  refused(blocked, { ...play(106), colour: 'yellow' });
  expect(chooseAction(game.project(first, player(1)))?.type).toBe('play');
  const end = act(first, { ...play(105), colour: 'red' });
  expect(end.table).not.toHaveProperty('pendingDraw');
  expect(end.table.sizes).toEqual([1, 0, 10]);
  expect(end.table.end).toEqual({
    reason: 'empty',
    winners: [1],
    score: points([...end.hands[0]!, ...end.hands[2]!]),
  });
});

it('settles a stack from recycled cards without drawing the top', () => {
  const discard = ids.filter((id) => ![23, 1, 48, 26, 2, 3, 4].includes(id));
  const base = position(
    [
      [23, 1],
      [48, 26],
      [2, 3],
    ],
    [...discard.filter((id) => id !== 0), 0],
    [4],
  );
  const state: CardState = {
    ...base,
    table: { ...base.table, options: { stack: 'yes' } },
  };
  const two = act(state, play(23));
  const four = act(two, play(48));
  const paid = act(four, draw, 2, ids);
  expect(paid.hands[2]).toEqual([2, 3, 4, 0, 5, 6]);
  expect(paid.discard).toEqual([48]);
});

it.each([19, 21])(
  'keeps a rival catch open on a two-seat extra turn after card %i',
  (card) => {
    const again = act(position([[card, 1], [2]]), play(card));
    expect(again.table).toMatchObject({ turn: 0, catchable: 0 });
    const penalty = act(again, caught, 1);
    expect(penalty.table).toMatchObject({
      turn: 0,
      sizes: [3, 1],
      catchable: null,
    });
    refused(act(again, draw), caught, 1);
  },
);
