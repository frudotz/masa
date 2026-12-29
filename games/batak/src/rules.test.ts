import { expect, it } from 'vitest';
import * as fc from 'fast-check';
import {
  act,
  ids,
  player,
  players,
  spectator,
  start,
  view,
} from './batak.test-helper';
import {
  batak,
  cards,
  chooseAction,
  faceOf,
  handPoints,
  legalActions,
  legalCards,
  suits,
  winningPlay,
} from './index';
import type { BatakState } from './index';

const bid = (bid: number) => ({ type: 'bid', bid }) as const;
const play = (card: number) => ({ type: 'play', card }) as const;
const pass = { type: 'pass' } as const;
const deal = { type: 'deal' } as const;
const resign = { type: 'resign' } as const;
const refused = (s: BatakState, input: unknown, seat = s.table.turn) =>
  expect(batak.validate(s, input, { actor: players[seat]! }).ok).toBe(false);

it('deals 13 unique cards each and rejects bad configurations and decks', () => {
  const state = start(3);
  expect(state.hands.flat()).toEqual(ids);
  expect(state.table.sizes).toEqual([13, 13, 13, 13]);
  expect(cards.map((c) => faceOf(c.suit, c.rank))).toEqual(ids);
  for (const config of [
    { players: players.slice(1) },
    { players: ['A', 'B', 'C', 'C'] },
    { players: ['', 'B', 'C', 'D'] },
    ...[4, -1, 0.5, -0].map((first) => ({ players, first })),
  ])
    expect(() => batak.create(config, ids)).toThrow();
  for (const order of [
    ids.slice(1),
    ...[1, -0, 52, 1.5].map((n) => [n, ...ids.slice(1)]),
  ])
    expect(() => batak.create({ players }, order)).toThrow();
});
it('cycles past permanent passes, then the high bidder names trump and leads', () => {
  const s = start(3);
  expect(legalActions(view(s))).toEqual([
    pass,
    ...[5, 6, 7, 8, 9, 10, 11, 12, 13].map(bid),
  ]);
  const raised = act(act(act(act(s, bid(5)), pass), bid(7)), pass);
  expect(raised.table.turn).toBe(3);
  refused(raised, bid(7));
  refused(raised, bid(6));
  const again = act(raised, bid(8));
  expect(again.table.turn).toBe(1);
  const won = act(again, pass);
  expect(won.table).toMatchObject({
    turn: 3,
    bid: 8,
    bidder: 3,
    phase: 'trump',
  });
  expect(legalActions(view(won))).toEqual(
    suits.map((suit) => ({ type: 'trump', suit })),
  );
  refused(won, { type: 'trump', suit: 'joker' });
  refused(won, play(39));
  expect(act(won, { type: 'trump', suit: 'diamonds' }).table).toMatchObject({
    turn: 3,
    phase: 'playing',
    trump: 'diamonds',
  });
});
it('allows the fourth player to bid, forces four on the opener after four passes and ends immediately on thirteen', () => {
  const three = act(act(act(start(2), pass), pass), pass);
  expect(three.table.turn).toBe(1);
  expect(act(three, bid(5)).table).toMatchObject({
    bidder: 1,
    bid: 5,
    phase: 'trump',
  });
  expect(act(three, pass).table).toMatchObject({
    bidder: 2,
    bid: 4,
    turn: 2,
    phase: 'trump',
  });
  expect(act(start(), bid(13)).table).toMatchObject({
    bidder: 0,
    bid: 13,
    phase: 'trump',
  });
});
const trick = (list: number[]) => list.map((card, seat) => ({ seat, card }));
it.each([
  [[1, 14], [], false, [14]],
  [[1, 14], [], true, [1, 14]],
  [[1, 2], [], false, [1, 2]],
  [[14, 25, 13, 1], [20], false, [25, 13]],
  [[14, 15, 1], [13], false, [14, 15]],
  [[14, 25, 1], [20, 4], true, [14, 25]],
  [[1, 5, 26], [14, 3], true, [5]],
  [[1, 2, 26], [14, 3], true, [1, 2]],
  [[26, 39], [14], false, [26, 39]],
  [[1, 2, 26], [14], false, [1, 2]],
  [[0, 1, 26], [12], true, [0]],
] as const)(
  'enforces legal cards for %j against %j',
  (hand, played, broken, expected) => {
    expect(legalCards(hand, trick([...played]), 'spades', broken)).toEqual(
      expected,
    );
  },
);

it('agrees with a brute force oracle comparing every candidate and every alternative', () => {
  fc.assert(
    fc.property(
      fc.shuffledSubarray(ids, { minLength: 16, maxLength: 16 }),
      fc.integer({ min: 0, max: 3 }),
      fc.integer({ min: 1, max: 13 }),
      fc.integer({ min: 0, max: 3 }),
      fc.boolean(),
      (order, n, size, trump, broken) => {
        const played = order.slice(0, n),
          hand = order.slice(3, 3 + size);
        const suit = (c: number) => Math.floor(c / 13);
        const lead = n ? suit(played[0]!) : -1;
        const value = (c: number) =>
          (suit(c) === trump ? 30 : suit(c) === lead ? 15 : 0) +
          ((c + 12) % 13);
        const best = Math.max(...played.map(value));
        // Lexicographic obligations: follow first, otherwise trump, then win if possible.
        function priority(c: number) {
          if (!n) return Number(broken || suit(c) !== trump);
          return (
            (suit(c) === lead ? 4 : suit(c) === trump ? 2 : 0) +
            Number(value(c) > best)
          );
        }
        const expected = hand.filter((c) =>
          hand.every((other) => priority(c) >= priority(other)),
        );
        expect(legalCards(hand, trick(played), suits[trump]!, broken)).toEqual(
          expected,
        );
        const complete = order.slice(0, 4);
        if (n)
          expect(value(winningPlay(trick(complete), suits[trump]!).card)).toBe(
            Math.max(...complete.map(value)),
          );
      },
    ),
    { seed: 81, numRuns: 1500 },
  );
});
it('exposes only proved voids and gives the next lead to the player who trumped', () => {
  let s = act(act(start(), bid(13)), { type: 'trump', suit: 'diamonds' });
  expect(s.table.voids).toEqual([[], [], [], []]);
  s = act(act(s, play(0)), play(13));
  expect(s.table.voids[1]).toEqual(['spades', 'diamonds']);
  expect(s.table.broken).toBe(false);
  s = act(s, play(27));
  expect(s.table.voids[2]).toEqual(['spades']);
  expect(s.table.broken).toBe(true);
  expect(act(s, play(39)).table).toMatchObject({
    turn: 2,
    tricks: [0, 0, 1, 0],
    trick: [],
  });
});
it.each([
  [[5, 0, 7, 1], 0, 5, [5, -5, 7, 1]],
  [[4, 3, 3, 3], 0, 5, [-5, 3, 3, 3]],
  [[1, 10, 0, 2], 1, 6, [1, 10, -6, 2]],
  [[0, 0, 0, 13], 3, 13, [-13, -13, -13, 13]],
  [[0, 5, 4, 4], 0, 4, [-4, 5, 4, 4]],
  [[4, 0, 4, 5], 0, 4, [4, -4, 4, 5]],
] as const)(
  'scores %j with bidder %i at %i',
  (tricks, seat, contract, expected) =>
    expect(handPoints(tricks, seat, contract)).toEqual(expected),
);
it('scores only after 13 tricks, rotates the opening seat, resets the hand and shares a final tie', () => {
  let s = act(act(start(3), bid(13)), { type: 'trump', suit: 'clubs' });
  for (let i = 0; i < 51; i++) s = act(s, legalActions(view(s))[0]!);
  expect(s.table.result).toBeNull();
  const last = legalActions(view(s))[0]!;
  const over = act(s, last);
  expect(over.table.scores).toEqual([-13, -13, -13, 13]);
  expect(batak.result(over)).toBeNull();
  expect(legalActions(view(over, 1))).toEqual([deal]);
  for (const facts of [null, [], [1, ...ids.slice(1)]])
    expect(batak.decide(over, deal, { actor: 'B' }, facts)).toEqual({
      ok: false,
      code: 'invalid-facts',
    });
  const fresh = act(over, deal, 1, [...ids].reverse());
  expect(fresh.table).toEqual({
    ...start().table,
    hand: 2,
    scores: over.table.scores,
  });
  expect(fresh.hands.flat()).toEqual([...ids].reverse());
  const end = act(
    { ...s, table: { ...s.table, hand: 11, scores: [13, 12, 12, -13] } },
    last,
  );
  expect(batak.result(end)).toEqual({ winners: ['A', 'D'] });
  refused(end, deal);
});
it('rejects malformed actions, bad facts, foreign cards and wrong turns', () => {
  const s = start();
  for (const a of [
    null,
    {},
    [],
    false,
    'bid',
    Object.create(pass),
    { type: 'bid' },
    bid(4),
    bid(14),
    bid(5.1),
    { ...bid(5), extra: true },
    { ...pass, card: 0 },
    { ...resign, bid: 1 },
    play(0),
    deal,
    { type: 'trump', suit: 'clubs' },
  ])
    refused(s, a);
  refused(s, pass, 2);
  expect(batak.validate(s, pass, { actor: 'Z' }).ok).toBe(false);
  expect(batak.decide(s, pass, { actor: 'A' }, ids).ok).toBe(false);
  const playing = act(act(s, bid(13)), { type: 'trump', suit: 'clubs' });
  for (const card of [-0, -1, 52, 1.2, 13, '1', null, NaN])
    refused(playing, { type: 'play', card });
  refused(playing, { ...play(1), extra: 0 });
  expect(batak.decide(playing, play(13), { actor: 'A' }, null).ok).toBe(false);
  expect(chooseAction(view(s, 1))).toBeNull();
  expect(chooseAction(batak.project(s, spectator))).toBeNull();
  expect(batak.project(s, player(5)).hand).toEqual([]);
});
it('accepts resignation out of turn, awards all remaining players and refuses further actions', () => {
  const end = act(start(), resign, 2);
  expect(batak.result(end)).toEqual({ winners: ['A', 'B', 'D'] });
  expect(legalActions(view(end))).toEqual([]);
  expect(batak.validate(end, resign, { actor: 'A' })).toEqual({
    ok: false,
    code: 'match-ended',
  });
});
