import { expect, it } from 'vitest';
import {
  act,
  id,
  ids,
  inventory,
  names,
  player,
  position,
  spectator,
} from './pisti.test-helper';
import {
  cards,
  chooseAction,
  cardPoints,
  isJack,
  legalActions,
  pisti as game,
  pistiBonus,
  points,
  rankOf,
  suits,
} from './index';
import type { PistiState } from './index';

const play = (card: number) => ({ type: 'play', card });
const refused = (s: PistiState, input: unknown, seat = s.table.turn) =>
  expect(game.validate(s, input, { actor: names[seat]! }).ok).toBe(false);

/** A full permutation whose centre cards are `centre` for two players. */
function orderWithCentre(centre: number[]) {
  const hands = ids.filter((card) => !centre.includes(card)).slice(0, 8);
  const rest = ids.filter(
    (card) => !hands.includes(card) && !centre.includes(card),
  );
  return [...hands, ...centre, ...rest];
}

it('has the standard deck and the usual card points totalling thirteen', () => {
  expect(cards).toHaveLength(52);
  expect(new Set(cards.map((c) => c.id))).toEqual(new Set(ids));
  for (const suit of suits)
    expect(cards.filter((c) => c.suit === suit)).toHaveLength(13);
  expect(points(ids)).toBe(13);
  expect(cardPoints(id('spades', 1))).toBe(1);
  expect(cardPoints(id('hearts', 11))).toBe(1);
  expect(cardPoints(id('clubs', 2))).toBe(2);
  expect(cardPoints(id('diamonds', 10))).toBe(3);
  expect(cardPoints(id('clubs', 10))).toBe(0);
  expect(cardPoints(id('diamonds', 2))).toBe(0);
  expect(rankOf(id('clubs', 11))).toBe(11);
  expect(isJack(id('clubs', 11))).toBe(true);
});

it('deals four each and four to the centre in two and four player hands', () => {
  const two = game.create({ players: names.slice(0, 2) }, ids);
  inventory(two);
  expect(two.hands).toEqual([
    [0, 1, 2, 3],
    [4, 5, 6, 7],
  ]);
  expect(two.pile).toEqual([8, 9, 10, 11]);
  expect(two.centreHidden).toEqual([8, 9, 10]);
  expect(two.table).toMatchObject({
    pileTop: 11,
    pileSize: 4,
    stock: 40,
    sizes: [4, 4],
    target: 101,
    turn: 0,
    faceUp: [11],
  });
  const four = game.create({ players: names }, ids);
  inventory(four);
  expect(four.table).toMatchObject({
    stock: 32,
    pileSize: 4,
    sizes: [4, 4, 4, 4],
  });
  expect(four.pile).toHaveLength(4);
  for (const bad of [
    { players: ['A'] },
    { players: ['A', 'B', 'C'] },
    { players: ['A', 'A'] },
    { players: ['A', ''] },
    { players: ['A', 'B'], first: 2 },
    { players: ['A', 'B'], first: 0.5 },
    { players: ['A', 'B'], target: 0 },
  ])
    expect(() => game.create(bad, ids)).toThrow();
  for (const bad of [
    ids.slice(1),
    [0, ...ids.slice(0, 51)],
    [52, ...ids.slice(1)],
  ])
    expect(() => game.create({ players: names.slice(0, 2) }, bad)).toThrow();
});

it('covers a turned centre jack and replaces an all-jack centre', () => {
  const jack = id('spades', 11);
  const turned = game.create(
    { players: names.slice(0, 2) },
    orderWithCentre([id('spades', 3), id('spades', 4), id('spades', 5), jack]),
  );
  inventory(turned);
  expect(turned.pile).toEqual([
    jack,
    id('spades', 3),
    id('spades', 4),
    id('spades', 5),
  ]);
  expect(turned.table.pileTop).toBe(id('spades', 5));
  expect(turned.centreHidden).toContain(jack);

  const jacks = suits.map((suit) => id(suit, 11));
  const allJack = game.create(
    { players: names.slice(0, 2) },
    orderWithCentre(jacks),
  );
  inventory(allJack);
  expect(allJack.table.pileTop).not.toBeNull();
  expect(isJack(allJack.table.pileTop!)).toBe(false);
  expect(allJack.pile).toHaveLength(4);
  expect(allJack.stock).toContain(id('clubs', 11));
});

it('captures on a matching rank or with a jack, otherwise adds to the pile', () => {
  const five = id('spades', 5);
  const start = position({
    hands: [
      [id('clubs', 5), id('clubs', 11), id('clubs', 3)],
      [id('hearts', 2)],
    ],
    pile: [id('hearts', 9), five],
    faceUp: [five],
  });
  const matched = act(start, play(id('clubs', 5)));
  expect(matched.captured[0]).toEqual([id('hearts', 9), five, id('clubs', 5)]);
  expect(matched.table).toMatchObject({ pileSize: 0, pileTop: null, turn: 1 });
  expect(matched.table.pistiCards).toEqual([[], []]);

  const jacked = act(start, play(id('clubs', 11)));
  expect(jacked.captured[0]).toHaveLength(3);
  expect(jacked.table.pistiCards).toEqual([[], []]);

  const added = act(start, play(id('clubs', 3)));
  expect(added.pile).toEqual([id('hearts', 9), five, id('clubs', 3)]);
  expect(added.table.pileTop).toBe(id('clubs', 3));
  expect(added.captured[0]).toEqual([]);
});

it('scores a pişti for a single card, and a double pişti jack on jack', () => {
  const single = position({
    hands: [[id('clubs', 5), id('clubs', 11)], [id('hearts', 2)]],
    pile: [id('spades', 5)],
    faceUp: [id('spades', 5)],
  });
  const pishti = act(single, play(id('clubs', 5)));
  expect(pishti.table.pistiCards).toEqual([[id('clubs', 5)], []]);
  expect(pishti.captured[0]).toEqual([id('spades', 5), id('clubs', 5)]);

  const jacked = act(single, play(id('clubs', 11)));
  expect(jacked.table.pistiCards).toEqual([[], []]);

  const loneJack = position({
    hands: [[id('clubs', 11), id('clubs', 5)], [id('hearts', 2)]],
    pile: [id('spades', 11)],
    faceUp: [id('spades', 11)],
  });
  const dbl = act(loneJack, play(id('clubs', 11)));
  expect(dbl.table.pistiCards).toEqual([[id('clubs', 11)], []]);
  expect(dbl.table.pistiCards[0]!.map(pistiBonus)).toEqual([20]);

  const ace = position({
    hands: [[id('clubs', 1)], [id('hearts', 2)]],
    pile: [id('spades', 1)],
    faceUp: [id('spades', 1)],
  });
  expect(act(ace, play(id('clubs', 1))).table.pistiCards).toEqual([
    [id('clubs', 1)],
    [],
  ]);
});

it('lets only the first captor see the hidden centre cards', () => {
  const hidden = [id('spades', 3), id('spades', 4), id('spades', 6)];
  const top = id('spades', 8);
  const start = position({
    hands: [[id('clubs', 8)], [id('hearts', 2)]],
    pile: [...hidden, top],
    centreHidden: hidden,
    faceUp: [top],
  });
  const before = (seat: number) =>
    game.project(start, seat === 4 ? spectator : player(seat));
  expect(before(0).known).toEqual([]);
  expect(before(1).known).toEqual([]);
  const after = act(start, play(id('clubs', 8)));
  expect(game.project(after, player(0)).known).toEqual(hidden);
  expect(game.project(after, player(1)).known).toEqual([]);
  expect(game.project(after, spectator).known).toEqual([]);
  expect(after.firstCaptor).toBe(0);
  expect(after.captured[0]).toHaveLength(5);
});

it('deals another four each when all hands are empty and the stock remains', () => {
  const batch = [
    id('spades', 4),
    id('spades', 6),
    id('spades', 7),
    id('spades', 9),
    id('hearts', 4),
    id('hearts', 6),
    id('hearts', 7),
    id('hearts', 9),
  ];
  const start = position({
    hands: [[id('clubs', 3)], [id('clubs', 4)]],
    pile: [id('spades', 12)],
    stock: batch,
    faceUp: [id('spades', 12)],
  });
  const mid = act(start, play(id('clubs', 3)));
  expect(mid.table.phase).toBe('playing');
  const next = act(mid, play(id('clubs', 4)));
  expect(next.hands[0]).toEqual(batch.slice(0, 4));
  expect(next.hands[1]).toEqual(batch.slice(4));
  expect(next.pile).toEqual([id('spades', 12), id('clubs', 3), id('clubs', 4)]);
  expect(next.table).toMatchObject({ sizes: [4, 4], turn: 0 });
  expect(next.table.stock).toBe(start.table.stock - 8);
});

it('gives the last pile to the last capturer and scores the hand', () => {
  const fillerA = [
    id('spades', 3),
    id('spades', 4),
    id('spades', 6),
    id('spades', 7),
  ];
  const fillerB = [id('hearts', 3), id('hearts', 4)];
  const pointA = [id('spades', 1), id('hearts', 11), id('clubs', 2)];
  const pointB = [id('diamonds', 10)];
  const used = new Set([
    ...fillerA,
    ...fillerB,
    ...pointA,
    ...pointB,
    id('spades', 9),
    id('diamonds', 3),
  ]);
  const rest = ids.filter((card) => !used.has(card));
  const start = position({
    hands: [[], [id('diamonds', 3)]],
    pile: [id('spades', 9)],
    captured: [
      [...pointA, ...fillerA, ...rest],
      [...pointB, ...fillerB],
    ],
    faceUp: [
      id('spades', 9),
      ...pointA,
      ...fillerA,
      ...pointB,
      ...fillerB,
      ...rest,
    ],
    turn: 1,
    lastCaptor: 0,
  });
  // Seat 0 holds no cards, so only seat 1 can be asked to play.
  const end = act(start, play(id('diamonds', 3)), 1);
  expect(end.table.phase).toBe('over');
  expect(end.captured[0]).toContain(id('spades', 9));
  expect(end.captured[0]).toContain(id('diamonds', 3));
  expect(end.table.result!.leftover).toEqual([]);
  expect(end.table.result!.majority).toBe(0);
  expect(end.table.result!.cardPoints[0]).toBe(points(end.captured[0]!));
  expect(end.table.scores[0]).toBe(end.table.result!.cardPoints[0]! + 3);
  expect(game.result(end)).toBeNull();
});

it('leaves an unclaimed last pile unscored when nobody captured', () => {
  const pileTop = id('spades', 1);
  const played = id('diamonds', 3);
  const rest = ids.filter(
    (card) => card !== pileTop && card !== played && card !== id('spades', 9),
  );
  const start = position({
    hands: [[], [played]],
    pile: [id('spades', 9), pileTop],
    captured: [rest, []],
    faceUp: [id('spades', 9), pileTop, ...rest],
    turn: 1,
    lastCaptor: null,
  });
  const end = act(start, play(played), 1);
  expect(end.table.result!.leftover).toEqual([
    id('spades', 9),
    pileTop,
    played,
  ]);
  expect(end.left).toEqual([id('spades', 9), pileTop, played]);
  expect(end.table.result!.cardPoints[0]).toBe(points(rest));
});

it('awards no majority points on a tie of captured cards', () => {
  const pileCard = id('spades', 9);
  const played = id('clubs', 9);
  const rest = ids.filter((card) => card !== pileCard && card !== played);
  const start = position({
    hands: [[], [played]],
    pile: [pileCard],
    captured: [rest.slice(0, 26), rest.slice(26)],
    faceUp: [pileCard, ...rest],
    turn: 1,
  });
  const end = act(start, play(played), 1);
  expect(end.captured.map((pile) => pile.length)).toEqual([26, 26]);
  expect(end.table.result!.majority).toBeNull();
  expect(end.table.result!.points).toEqual(
    end.captured.map((pile, seat) => points(pile) + (seat === 1 ? 10 : 0)),
  );
});

const four = (over: Partial<Parameters<typeof position>[0]> = {}) =>
  position({
    hands: [
      [id('clubs', 5), id('clubs', 3)],
      [id('hearts', 5), id('hearts', 2)],
      [id('diamonds', 5), id('hearts', 7)],
      [id('hearts', 6), id('hearts', 8)],
    ],
    pile: [id('spades', 5)],
    faceUp: [id('spades', 5)],
    ...over,
  });

it('lets partners collect into one heap and look at the same centre cards', () => {
  const hidden = [id('spades', 3), id('spades', 4), id('spades', 6)];
  const start = four({
    pile: [...hidden, id('spades', 5)],
    centreHidden: hidden,
  });
  const first = act(start, play(id('clubs', 5)));
  for (const seat of [0, 2])
    expect(game.project(first, player(seat)).known).toEqual(hidden);
  for (const seat of [1, 3])
    expect(game.project(first, player(seat)).known).toEqual([]);
  expect(first.table).toMatchObject({ capturedCounts: [5, 0], lastCaptor: 0 });
  // The partner adds to the same heap; the other side has its own.
  const last = [
    play(id('hearts', 5)),
    play(id('diamonds', 5)),
    play(id('hearts', 6)),
  ].reduce((state, action) => act(state, action), first);
  expect(last.captured[0]).toEqual([
    ...hidden,
    id('spades', 5),
    id('clubs', 5),
    id('hearts', 5),
    id('diamonds', 5),
  ]);
  expect(last.table).toMatchObject({
    capturedCounts: [7, 0],
    pistiCards: [[id('diamonds', 5)], []],
  });
});

it('scores four players by side and lets both partners win', () => {
  const played = id('diamonds', 3);
  const lying = [id('spades', 1), id('spades', 9)];
  const rest = ids.filter((card) => card !== played && !lying.includes(card));
  const start = position({
    hands: [[], [], [], [played]],
    pile: lying,
    captured: [rest.slice(0, 20), rest.slice(20)],
    pistiCards: [[id('spades', 4)], []],
    turn: 3,
    // The partner of the last player took the last pile.
    lastCaptor: 1,
    scores: [100, 140],
    target: 141,
  });
  const end = act(start, play(played), 3);
  expect(end.captured[1]!.slice(-3)).toEqual([...lying, played]);
  const { result, scores } = end.table;
  expect(result!.majority).toBe(1);
  expect(result!.points).toEqual([
    points(end.captured[0]!) + 10,
    points(end.captured[1]!) + 3,
  ]);
  expect(result!.points[0]! + result!.points[1]!).toBe(26);
  expect(scores).toEqual([100 + result!.points[0]!, 140 + result!.points[1]!]);
  expect(end.table.end).toEqual({ reason: 'score', winners: [1, 3] });
  expect(game.result(end)).toEqual({ winners: ['B', 'D'] });
});

it('gives the match to the other side when one of four resigns', () => {
  // Being behind does not matter.
  const end = act(four({ scores: [5, 90] }), { type: 'resign' }, 3);
  expect(end.table.end).toEqual({ reason: 'resignation', winners: [0, 2] });
});

it('bot adds a point card at the end only when it stays with its side', () => {
  const state = four({
    hands: [
      [id('clubs', 1), id('clubs', 4)],
      [id('hearts', 12), id('hearts', 13)],
      [id('hearts', 7), id('hearts', 9)],
      [id('hearts', 6), id('hearts', 8)],
    ],
    pile: [id('spades', 9), id('spades', 5)],
    // Nobody holds another ace, four or jack.
    faceUp: suits.flatMap((suit) => [
      ...(suit === 'clubs' ? [] : [id(suit, 1), id(suit, 4)]),
      id(suit, 11),
    ]),
  });
  const view = game.project(state, player(0));
  const chosen = (lastCaptor: number) =>
    chooseAction({ ...view, table: { ...view.table, stock: 0, lastCaptor } });
  // Side 0 is also what a capture by the partner in seat 2 leaves behind.
  expect(chosen(0)).toEqual(play(id('clubs', 1)));
  expect(chosen(1)).toEqual(play(id('clubs', 4)));
});

it('ends the match at the target, higher score winning a shared hand', () => {
  const pileCard = id('spades', 9);
  const played = id('clubs', 9);
  const ace = id('spades', 1);
  const rest = ids.filter((card) => ![pileCard, played, ace].includes(card));
  const start = position({
    hands: [[], [played]],
    pile: [pileCard],
    captured: [[ace, ...rest.slice(0, 24)], rest.slice(24)],
    faceUp: [pileCard, ace, ...rest],
    turn: 1,
    scores: [20, 19],
    target: 21,
  });
  const end = act(start, play(played), 1);
  // Seat 1 gains a pişti (10) plus its captured cards; seat 0 gains the ace.
  expect(end.table.end?.reason).toBe('score');
  expect(end.table.end!.winners).toEqual([1]);
  expect(game.result(end)).toEqual({ winners: ['B'] });
});

it('starts the next hand on a deal action with a fresh permutation', () => {
  const start = position({
    hands: [[id('clubs', 3)], [id('clubs', 4)]],
    pile: [id('spades', 12)],
    faceUp: [id('spades', 12)],
  });
  const over: PistiState = {
    ...start,
    table: { ...start.table, phase: 'over' },
  };
  inventory(over);
  expect(legalActions(game.project(over, player(1)))).toEqual([
    { type: 'deal' },
  ]);
  const decided = game.decide(over, { type: 'deal' }, { actor: 'B' }, null);
  expect(decided).toEqual({ ok: false, code: 'invalid-facts' });
  const freshOrder = [...ids.slice(20), ...ids.slice(0, 20)];
  const next = act(over, { type: 'deal' }, 1, freshOrder);
  expect(next.table).toMatchObject({
    hand: 2,
    first: 1,
    turn: 1,
    phase: 'playing',
  });
  expect(next.table.faceUp).toHaveLength(1);
  expect(next.captured).toEqual([[], []]);
  expect(next.table.scores).toEqual([0, 0]);
});

it('refuses malformed, foreign and out-of-turn actions', () => {
  const start = position({
    hands: [[id('clubs', 5), id('clubs', 11)], [id('hearts', 2)]],
    pile: [id('spades', 5)],
    faceUp: [id('spades', 5)],
  });
  for (const input of [
    null,
    42,
    'play',
    [],
    {},
    { type: 'play' },
    { type: 'play', card: id('hearts', 2) },
    { type: 'play', card: 52 },
    { type: 'play', card: -1 },
    { type: 'play', card: 1.5 },
    { type: 'play', card: -0 },
    { type: 'play', card: '5' },
    { type: 'play', card: id('clubs', 5), extra: 1 },
    { type: 'draw' },
    { type: 'deal' },
    { type: 'reshuffle' },
  ])
    refused(start, input);
  refused(start, play(id('hearts', 2)), 1);
  expect(game.validate(start, play(id('clubs', 5)), { actor: 'Z' }).ok).toBe(
    false,
  );
  expect(game.validate(start, play(id('clubs', 5)), { actor: 'A' })).toEqual({
    ok: true,
    value: play(id('clubs', 5)),
  });
  const resigned = act(start, { type: 'resign' }, 1);
  expect(resigned.table.end).toEqual({
    reason: 'resignation',
    winners: [0],
  });
  refused(resigned, { type: 'resign' }, 0);
  expect(game.validate(resigned, { type: 'deal' }, { actor: 'A' })).toEqual({
    ok: false,
    code: 'match-ended',
  });
});

it('offers only the turn player actions, and deal to anyone between hands', () => {
  const start = position({
    hands: [[id('clubs', 5)], [id('hearts', 2)]],
    pile: [id('spades', 5)],
    faceUp: [id('spades', 5)],
  });
  expect(legalActions(game.project(start, player(0)))).toEqual([
    play(id('clubs', 5)),
  ]);
  expect(legalActions(game.project(start, player(1)))).toEqual([]);
  expect(legalActions(game.project(start, spectator))).toEqual([]);
  expect(chooseAction(game.project(start, spectator))).toBeNull();
  expect(chooseAction(game.project(start, player(1)))).toBeNull();
});

it('bot takes a pişti, a double pişti and a valuable jack capture', () => {
  const pishti = position({
    hands: [[id('clubs', 3), id('clubs', 5)], [id('hearts', 2)]],
    pile: [id('spades', 5)],
    faceUp: [id('spades', 5)],
  });
  expect(chooseAction(game.project(pishti, player(0)))).toEqual(
    play(id('clubs', 5)),
  );
  const dbl = position({
    hands: [[id('clubs', 3), id('clubs', 11)], [id('hearts', 2)]],
    pile: [id('spades', 11)],
    faceUp: [id('spades', 11)],
  });
  expect(chooseAction(game.project(dbl, player(0)))).toEqual(
    play(id('clubs', 11)),
  );
  const big = position({
    hands: [[id('clubs', 3), id('clubs', 11)], [id('hearts', 2)]],
    pile: [id('spades', 4), id('spades', 6), id('spades', 8), id('spades', 10)],
    faceUp: [id('spades', 10)],
  });
  expect(chooseAction(game.project(big, player(0)))).toEqual(
    play(id('clubs', 11)),
  );
});

it('bot does not lead a jack or give away a likely pişti', () => {
  const lead = position({
    hands: [[id('clubs', 11), id('clubs', 4)], [id('hearts', 2)]],
    pile: [],
    faceUp: [id('spades', 4)],
  });
  expect(chooseAction(game.project(lead, player(0)))).not.toEqual(
    play(id('clubs', 11)),
  );

  const nines = suits.map((suit) => id(suit, 9));
  const risky = position({
    hands: [
      [id('spades', 7), id('clubs', 9)],
      [id('hearts', 12), id('hearts', 13)],
    ],
    pile: [],
    captured: [[], nines.filter((card) => card !== id('clubs', 9))],
    faceUp: nines.filter((card) => card !== id('clubs', 9)),
  });
  // Every other nine is seen, so the nine cannot be matched for a pişti.
  expect(chooseAction(game.project(risky, player(0)))).toEqual(
    play(id('clubs', 9)),
  );
  const view = game.project(risky, player(0));
  expect(chooseAction(view)).toEqual(chooseAction(view));
});

it.each([101, 151])(
  'shares the win when both sides reach exactly %i',
  (target) => {
    const start = position({
      hands: [[], [51]],
      pile: [50],
      captured: [ids.slice(0, 26), ids.slice(26, 50)],
      lastCaptor: 1,
      faceUp: ids.slice(0, 51),
      turn: 1,
      // Two suits each, with both special cards on the second side.
      scores: [target - 4, target - 9],
      target,
    });
    const end = act(start, play(51), 1);
    expect(end.table.scores).toEqual([target, target]);
    expect(end.table.end?.winners).toEqual([0, 1]);
  },
);
