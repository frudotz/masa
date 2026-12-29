import { expect, it } from 'vitest';
import { act, ids, player, players, start, view } from './batak.test-helper';
import {
  batak,
  chooseAction,
  legalActions,
  openSeat,
  tricksOf,
  type BatakOptions,
  type BatakState,
} from './index';

const bid = (bid: number) => ({ type: 'bid', bid }) as const;
const play = (card: number) => ({ type: 'play', card }) as const;
const trump = (suit: 'spades' | 'hearts' | 'diamonds' | 'clubs') =>
  ({ type: 'trump', suit }) as const;
const pass = { type: 'pass' } as const;
const says = (s: BatakState, input: unknown, seat = s.table.turn) => {
  const answer = batak.validate(s, input, { actor: players[seat]! });
  return answer.ok || answer.code;
};
const finish = (s: BatakState) => {
  while (!s.table.result) s = act(s, legalActions(view(s))[0]!);
  return s;
};

it('knows its options and refuses every other combination', () => {
  for (const options of [
    {},
    { form: 'pairs' },
    { form: 'pairs-spades', hands: 11 },
    { form: 'pairs', hands: 7 },
    { form: 'pairs', hands: 5, trump: 'spades' },
  ])
    expect(() =>
      batak.create({ players, options: options as BatakOptions }, ids),
    ).toThrow();
});

it.each(['auction', 'pairs', 'spades'] as const)(
  '%s ends after five hands if the table chose five',
  (form) => {
    let s = start(0, { form, hands: 5 });
    for (let hand = 1; hand < 5; hand++) {
      s = finish(s);
      expect(s.table.end).toBeNull();
      s = act(s, { type: 'deal' });
      expect(s.table.options).toEqual({ form, hands: 5 });
    }
    s = finish(s);
    expect(s.table.end?.reason).toBe('score');
  },
);

it('a match saved without options goes on as individual auction Batak over eleven hands', () => {
  const { options, ...old } = start().table;
  expect(options).toEqual({ form: 'auction', hands: 11 });
  let s: BatakState = { ...start(), table: old };
  expect(legalActions(view(s))[1]).toEqual(bid(5));
  for (let i = 0; i < 4; i++) s = act(s, pass);
  expect(s.table).toMatchObject({ bid: 4, bidder: 0 });
  s = finish(act(s, trump('clubs')));
  expect(s.table.end).toBeNull();
  const last = { ...s, table: { ...s.table, hand: 10 } };
  expect(finish(act(last, { type: 'deal' })).table.end).not.toBeNull();
});

// --- Koz Maça ---------------------------------------------------------------------------------

it('Koz Maça: everybody promises once, nobody passes, spades are trumps and the highest leads', () => {
  let s = start(3, { form: 'spades' });
  expect(legalActions(view(s))).toEqual(
    Array.from({ length: 13 }, (_, i) => bid(i + 1)),
  );
  expect(says(s, pass)).toBe('illegal-action');
  expect(says(s, bid(0))).toBe('invalid-action');
  expect(says(s, bid(14))).toBe('invalid-action');
  s = act(s, bid(4));
  expect(says(s, bid(1), 3)).toBe('not-your-turn');
  // Lower than the one before is fine: it is no auction. Thirteen does not end it either.
  s = act(act(s, bid(1)), bid(6));
  expect(s.table).toMatchObject({ phase: 'bidding', turn: 2, trump: null });
  s = act(s, bid(6));
  expect(s.table).toMatchObject({
    declared: [1, 6, 6, 4],
    phase: 'playing',
    trump: 'spades',
    turn: 1,
    bidder: null,
    bid: 0,
  });
  expect(s.table.open).toBeUndefined();
});

it('Koz Maça: a kept promise earns exactly itself, a missed one costs it', () => {
  let s = start(0, { form: 'spades' });
  for (const n of [3, 1, 2, 5]) s = act(s, bid(n));
  const { table } = s;
  // Seat 3 leads the last trick with the only trump.
  const hands = [[13], [26], [39], [0]];
  const played = ids
    .filter((c) => ![0, 13, 26, 39].includes(c))
    .map((card, i) => ({ card, seat: i % 4 }));
  const over = act(
    {
      ...s,
      hands,
      table: {
        ...table,
        turn: 3,
        sizes: [1, 1, 1, 1],
        tricks: [7, 0, 2, 3],
        played,
      },
    },
    play(0),
  );
  let end = over;
  for (const card of [13, 26, 39]) end = act(end, play(card));
  expect(end.table.tricks).toEqual([7, 0, 2, 4]);
  expect(end.table.result).toEqual({ points: [3, -1, 2, -5] });
  expect(end.table.scores).toEqual([3, -1, 2, -5]);
});

// --- Pairs ------------------------------------------------------------------------------------

const contract = (first = 0) =>
  act(act(start(first, { form: 'pairs' }), bid(13)), trump('diamonds'));

it('pairs: bids begin at eight, and four passes leave seven to the opener', () => {
  let s = start(2, { form: 'pairs' });
  expect(legalActions(view(s))).toEqual([
    pass,
    ...[8, 9, 10, 11, 12, 13].map(bid),
  ]);
  expect(says(s, bid(7))).toBe('invalid-action');
  for (let i = 0; i < 4; i++) s = act(s, pass);
  expect(s.table).toMatchObject({ bid: 7, bidder: 2, phase: 'trump' });
});

it('pairs: the partner lies open once trump is named and only the bidder plays it', () => {
  const bidding = act(start(0, { form: 'pairs' }), bid(13));
  expect(bidding.table.open).toBeUndefined();
  let s = contract();
  expect(openSeat(s.table)).toBe(2);
  expect(s.table.open).toEqual(s.hands[2]);
  expect(s.table).toMatchObject({ turn: 0, from: 0 });
  s = act(act(s, play(0)), play(13));
  expect(s.table).toMatchObject({ turn: 0, from: 2 });
  // Seat 2 has only diamonds. Its own player watches; the bidder cannot play an own card now.
  expect(says(s, play(26), 2)).toBe('not-your-turn');
  expect(says(s, play(1), 0)).toBe('illegal-action');
  expect(legalActions(batak.project(s, player(2)))).toEqual([]);
  const after = act(s, play(27), 0);
  expect(after.table.open).not.toContain(27);
  expect(after.hands[2]).toEqual(after.table.open);
  expect(after.hands[0]).toHaveLength(12);
  expect(after.table.played.at(-1)).toEqual({ seat: 2, card: 27 });
  // The open hand wins, so it leads, and the bidder is on turn for it.
  const next = act(after, play(39));
  expect(next.table).toMatchObject({ turn: 0, from: 2, tricks: [0, 0, 1, 0] });
});

it.each([
  [8, [5, 2, 4, 2], [9, 4, 9, 4]],
  [8, [5, 6, 2, 0], [-8, 6, -8, 6]],
  [10, [9, 0, 4, 0], [13, -10, 13, -10]],
  [10, [9, 1, 3, 0], [12, 1, 12, 1]],
] as const)('pairs: %i bid with tricks %j', (goal, tricks, points) => {
  const s = contract();
  const before = [...tricks];
  before[0]!--;
  // The bidder takes the last trick with the ace of trumps.
  const played = ids
    .filter((c) => ![26, 0, 1, 2].includes(c))
    .map((card, i) => ({ card, seat: i % 4 }));
  let end: BatakState = {
    ...s,
    hands: [[26], [0], [1], [2]],
    table: {
      ...s.table,
      bid: goal,
      open: [1],
      sizes: [1, 1, 1, 1],
      tricks: before,
      played,
    },
  };
  for (const card of [26, 0, 1, 2]) end = act(end, play(card));
  expect(end.table.tricks).toEqual(tricks);
  expect(tricksOf(end.table, 0)).toBe(tricks[0] + tricks[2]);
  expect(end.table.result).toEqual({ points });
});

it('pairs: both partners win or lose, also when one resigns', () => {
  const s = contract(1);
  expect(batak.result(act(s, { type: 'resign' }, 2))).toEqual({
    winners: ['B', 'D'],
  });
  const over = finish({ ...s, table: { ...s.table, hand: 11 } });
  // Seat 2 holds all the trumps, so the defenders win.
  expect(batak.result(over)!.winners).toEqual(['A', 'C']);
});

it('the bots promise, leave the partner the contract and play the open hand', () => {
  const spades = start(0, { form: 'spades' });
  expect(chooseAction(view(spades))).toEqual(bid(13));
  expect(chooseAction(view(act(spades, bid(3))))).toEqual(bid(1));
  let s = start(0, { form: 'pairs' });
  s = act(act(s, bid(8)), pass);
  expect(chooseAction(view(s))).toEqual(pass);
  s = act(act(contract(), play(0)), play(13));
  const move = chooseAction(view(s))!;
  expect(move.type === 'play' && s.table.open!.includes(move.card)).toBe(true);
});

it('spends the lowest compulsory trump when the partner leads an ace', () => {
  // The bidder controls the opposite hand. It has only diamonds and must trump.
  const state = act(act(contract(), play(0)), play(13));
  expect(chooseAction(view(state))).toEqual(play(27));
});
