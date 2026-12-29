import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { canonical } from '@masa/game-engine';
import {
  batak,
  type BatakView,
  type BatakAction,
  type BatakViewEvent,
} from '@masa/game-batak';
import { Deal, deal, forge } from './dealer.test-helper';
import type { Intent } from './port';
import { tableOf } from './port';
import { choose, readSettings, terms } from './rules';

type Game = Awaited<ReturnType<typeof deal<'batak'>>>;

/** The next entry, honest, and a way to ask guest 1 about a changed one. */
async function next(game: Game) {
  const own = await game.entry();
  let intent: Intent = null;
  let entry = own;
  if (!entry) {
    const { phase, turn } = game.table;
    const port =
      phase === 'over'
        ? game.ports[0]!
        : game.ports.find(({ seat }) => seat === turn)!;
    const signed = await game.sign(port, choose(port.view!, port.seat)!);
    intent = signed.intent;
    entry = (await game.entry(signed.intent, signed.opening))!;
  }
  expect(entry.answers.every(Boolean)).toBe(true);
  const honest = entry.detail(1);
  const check = async (
    table: Partial<BatakView['table']>,
    event: Partial<BatakViewEvent> = {},
    view: Partial<BatakView> = {},
    who = intent,
  ) => {
    // As it would arrive: what is undefined is not sent.
    const forged = JSON.parse(
      JSON.stringify({ ...honest.view.table, ...table }),
    ) as BatakView['table'];
    const happened = honest.event && {
      ...honest.event,
      table: forged,
      ...event,
    };
    const sent = await forge(
      'batak',
      game.at,
      entry.body,
      { ...honest.view, table: forged, ...view },
      happened,
    );
    return game.ports[1]!.check(game.at, sent.entry, who, sent.detail);
  };
  return { ...entry, intent, honest, check };
}
/** Plays on until the next entry is of the kind that a test needs. */
async function reach(
  game: Game,
  isIt: (event: BatakViewEvent, view: BatakView, before: BatakView) => boolean,
) {
  for (;;) {
    const entry = await next(game);
    const { event, view } = entry.honest;
    if (event && isIt(event, view, game.ports[1]!.view!)) return entry;
    await entry.commit();
    if (game.table.end) throw new Error('Match over');
  }
}

test.each([2, 3, 4])(
  'Batak with %i people certifies the same eleven hands for every guest',
  async (people) => {
    const game = await deal('batak', people, people - 1);
    if (people === 2) expect(game.ports[0]!.table.order).toEqual([0, 7, 1, 6]);
    while (!game.table.end) {
      const { action, actor } = await game.step();
      if (
        game.ports[0]!.table.bots.includes(game.ports[0]!.table.order[actor]!)
      )
        expect(['deal', 'resign']).not.toContain(action.type);
    }
    expect(game.table.hand).toBe(11);
    for (const guest of game.ports.slice(1))
      expect(guest.view!.table).toEqual(game.table);
  },
  60000,
);

test('a guest rejects a false opening, bot action, bid, or trump', async () => {
  const game = new Deal('batak', 3, 3);
  const opening = await next(game);
  const { hand } = opening.honest.view;
  expect(await opening.check({})).toBe(true);
  expect(await opening.check({ turn: 1 })).toBe(false);
  expect(await opening.check({ scores: [1, 0, 0, 0] })).toBe(false);
  for (const card of [-1, 52, hand[1]!])
    expect(
      await opening.check({}, {}, { hand: [card, ...hand.slice(1)] }),
    ).toBe(false);
  await opening.commit();
  const bot = await next(game);
  expect(await bot.check({}, { actor: 0 })).toBe(false);
  expect(await bot.check({ bid: 14 })).toBe(false);
  expect(await bot.check({ passed: [0] })).toBe(false);
  expect(await bot.check({}, { action: { type: 'bid', bid: 4 } })).toBe(false);
  await bot.commit();
  const trump = await reach(game, (e) => e.action.type === 'trump');
  expect(await trump.check({ trump: null })).toBe(false);
  expect(await trump.check({ bidder: null })).toBe(false);
  expect(await trump.check({}, { hand })).toBe(false);
});

test('the guest counts every trick, the penalty, the redeal and the winners', async () => {
  const game = await deal('batak', 2);
  const trick = await reach(game, (_, v) => v.table.played.length === 4);
  const t = trick.honest.view.table;
  expect(await trick.check({ turn: (t.turn + 1) % 4 })).toBe(false);
  expect(await trick.check({ tricks: [0, 0, 0, 0] })).toBe(false);
  expect(await trick.check({ sizes: [13, 13, 13, 13] })).toBe(false);
  expect(await trick.check({ broken: !t.broken })).toBe(false);
  await trick.commit();
  const over = await reach(game, (_, v) => !!v.table.result);
  expect(await over.check({ result: { points: [0, 0, 0, 0] } })).toBe(false);
  expect(await over.check({ scores: [0, 0, 0, 0] })).toBe(false);
  await over.commit();
  const fresh = await next(game);
  expect(await fresh.check({ first: 0 })).toBe(false);
  expect(await fresh.check({ hand: 1 })).toBe(false);
  expect(await fresh.check({}, { hand: null })).toBe(false);
  await fresh.commit();
  const last = await reach(game, (_, v) => !!v.table.end);
  expect(await last.check({ end: null })).toBe(false);
  expect(await last.check({ end: { reason: 'score', winners: [] } })).toBe(
    false,
  );
}, 60000);

/** A guest checks an invented sequence against a known hand, including the signatures' actor slots. */
async function contract(hand: readonly number[]) {
  const game = new Deal('batak', 4);
  const guest = game.ports[1]!;
  const opening = await next(game);
  const view = {
    ...opening.honest.view,
    hand,
  };
  const start = await forge('batak', game.at, opening.body, view, null);
  expect(await guest.check(game.at, start.entry, null, start.detail)).toBe(
    true,
  );
  await guest.apply(game.at, start.entry, null, start.detail);
  game.revision++;
  async function attempt(action: BatakAction, accept = true) {
    const { table } = guest.view!;
    const actor = table.turn;
    const { intent } = await game.sign(game.ports[actor]!, action);
    const state = {
      kind: 'full' as const,
      table,
      hands: table.players.map(() =>
        action.type === 'play' ? [action.card] : [],
      ),
    };
    const decision = batak.decide(
      state,
      action,
      { actor: table.players[actor]! },
      null,
    );
    if (!decision.ok) throw new Error(decision.code);
    const event = batak.projectEvent(decision.value, {
      kind: 'player',
      playerId: table.players[1]!,
    });
    const nextView = batak.reduceView(guest.view!, event, 0);
    const sent = await forge('batak', game.at, opening.body, nextView, event);
    expect(await guest.check(game.at, sent.entry, intent, sent.detail)).toBe(
      accept,
    );
    if (accept) {
      expect(await guest.check(game.at, sent.entry, null, sent.detail)).toBe(
        false,
      );
      await guest.apply(game.at, sent.entry, intent, sent.detail);
      game.revision++;
    }
  }
  await attempt({ type: 'bid', bid: 13 });
  await attempt({ type: 'trump', suit: 'hearts' });
  const play = (card: number, ok = true) => attempt({ type: 'play', card }, ok);
  return play;
}

test('guest refuses contradictions even with recomputed public moves and valid digests', async () => {
  // Guest 1 has all diamonds. Seat 2 will discard a club on spades.
  const play = await contract(Array.from({ length: 13 }, (_, i) => 26 + i));
  await play(26, false); // guest's card
  await play(5);
  await play(26);
  await play(40);
  await play(1);
  await play(5, false); // seen
  await play(7);
  await play(27);
  await play(9, false); // proved void
  await play(17, false); // discarded without trump
  await play(41);
  await play(10, false); // would have beaten the six before
  await play(2);
});

test('a valid private digest cannot change the public move certified for the others', async () => {
  const game = await deal('batak', 4);
  const guest = game.ports[1]!;
  const { body, intent, honest } = await next(game);
  const before = guest.view!;
  const { table } = before;
  const action: BatakAction =
    honest.event!.action.type === 'pass'
      ? { type: 'bid', bid: 5 }
      : { type: 'pass' };
  const decision = batak.decide(
    { kind: 'full', table, hands: [[], before.hand, [], []] },
    action,
    { actor: table.players[0]! },
    null,
  );
  if (!decision.ok) throw new Error(decision.code);
  const event = batak.projectEvent(decision.value, {
    kind: 'player',
    playerId: table.players[1]!,
  });
  const forged = await forge(
    'batak',
    game.at,
    body,
    batak.reduceView(before, event, 0),
    event,
  );
  expect(await guest.check(game.at, forged.entry, intent, forged.detail)).toBe(
    true,
  );
  expect(await guest.check(game.at, body, intent, forged.detail)).toBe(false);
});

test('a guest holding one heart disproves a lead of unbroken hearts from a full hand', async () => {
  const play = await contract([
    13,
    ...Array.from({ length: 12 }, (_, i) => 26 + i),
  ]);
  await play(14, false);
  await play(4);
});

test.each([
  [2, 'pairs'],
  [3, 'pairs'],
  [4, 'pairs'],
  [2, 'spades'],
  [4, 'spades'],
] as const)(
  'Batak with %i people as %s certifies the same five hands for every guest',
  async (people, form) => {
    const game = await deal('batak', people, 1, { form, hands: 5 });
    while (!game.table.end) await game.step();
    expect(game.table.hand).toBe(5);
    for (const guest of game.ports.slice(1))
      expect(guest.view!.table).toEqual(game.table);
  },
  60000,
);

test('only the known options with allowed values make a table', () => {
  const start = (settings: unknown) =>
    ({
      ...terms('batak'),
      settings,
      match: 'm',
      room: 'r',
      authority: 0,
    }) as never;
  const opens = (settings: unknown) =>
    tableOf(start(settings), 1, [0, 1], null as never)?.options ?? null;
  const options = { form: 'pairs', hands: 5 };
  expect(opens({ first: 0, options })).toEqual(options);
  for (const settings of [
    null,
    [],
    {},
    { first: 0 },
    { options },
    { first: 4, options },
    { first: -0, options },
    { first: 0.5, options },
    { first: 0, options, trump: 'spades' },
    { first: 0, options: null },
    { first: 0, options: {} },
    { first: 0, options: { form: 'pairs' } },
    { first: 0, options: { ...options, forced: 4 } },
    { first: 0, options: { form: 'pairs', hands: '5' } },
    { first: 0, options: { form: 'eşli koz maça', hands: 5 } },
    { first: 0, options: ['pairs', 5] },
  ])
    expect(opens(settings), JSON.stringify(settings)).toBeNull();
  // A game without options knows no such key, not even an empty one.
  expect(terms('checkers').settings).toEqual({ first: 0 });
  expect(readSettings('checkers', { first: 0, options: {} })).toBeNull();
  expect(readSettings('checkers', { first: 1 })).toEqual({
    first: 1,
    options: {},
  });
});

test('a guest refuses other rules than the signed ones, from the first deal on', async () => {
  const game = new Deal('batak', 2, 0, { form: 'pairs', hands: 5 });
  const opening = await next(game);
  const { options: signed, ...old } = opening.honest.view.table;
  expect(signed).toEqual({ form: 'pairs', hands: 5 });
  expect(await opening.check({})).toBe(true);
  for (const options of [
    { form: 'pairs', hands: 11 },
    { form: 'auction', hands: 5 },
    { form: 'spades', hands: 5 },
  ] as const)
    expect(await opening.check({ options })).toBe(false);
  expect(old).not.toHaveProperty('declared');
  expect(await opening.check({ declared: [null, null, null, null] })).toBe(
    false,
  );
  await opening.commit();
  const move = await next(game);
  expect(await move.check({ options: { form: 'pairs', hands: 11 } })).toBe(
    false,
  );
});

test('a guest checks the open hand: its own exactly, another one against all it knows', async () => {
  // Two people are partners. With three, guest 1 defends.
  for (const people of [2, 3]) {
    const game = new Deal('batak', people, 0, { form: 'pairs', hands: 5 });
    const named = await reach(game, (e) => e.action.type === 'trump');
    const { table, hand } = named.honest.view;
    const { open } = table;
    expect(open).toHaveLength(13);
    expect(await named.check({})).toBe(true);
    const own = hand.find((c) => !open!.includes(c)) ?? 0;
    const forged = [
      open!.slice(1),
      [own, ...open!.slice(1)],
      [open![1]!, ...open!.slice(1)],
      [52, ...open!.slice(1)],
    ];
    // Whoever holds the open hand also notices a card that nobody else could miss.
    if (canonical(open) === canonical(hand)) {
      const other = Array.from({ length: 52 }, (_, c) => c).find(
        (c) => !hand.includes(c),
      )!;
      forged.push([other, ...open!.slice(1)]);
    }
    for (const cards of forged)
      expect(await named.check({ open: cards }), String(people)).toBe(false);
    expect(await named.check({ open: undefined } as never)).toBe(false);
    expect(await named.check({ from: (table.from! + 1) % 4 })).toBe(false);
    await named.commit();

    // Nobody but the bidder plays the open hand, and its cards leave it one by one.
    const dummy = (table.bidder! + 2) % 4;
    const played = await reach(
      game,
      (_e, v) => v.table.played.at(-1)?.seat === dummy,
    );
    expect(played.honest.event!.actor).toBe(table.bidder);
    expect(await played.check({}, { actor: dummy })).toBe(false);
    expect(await played.check({ open: open! })).toBe(false);
    expect(
      await played.check({
        played: played.honest.view.table.played.map((p, i, all) =>
          i === all.length - 1 ? { ...p, seat: table.bidder! } : p,
        ),
      }),
    ).toBe(false);
    await played.commit();
    const over = await reach(game, (_e, v) => !!v.table.result);
    const [a, b] = over.honest.view.table.result!.points;
    expect(await over.check({ result: { points: [a!, b!, b!, a!] } })).toBe(
      false,
    );
  }
});

test('a guest checks the promises of Koz Maça and who leads', async () => {
  const game = new Deal('batak', 2, 0, { form: 'spades', hands: 5 });
  const last = await reach(game, (_, v) => v.table.phase === 'playing');
  const { declared, turn } = last.honest.view.table;
  expect(await last.check({ turn: (turn + 1) % 4 })).toBe(false);
  expect(await last.check({ trump: 'hearts' })).toBe(false);
  expect(
    await last.check({ declared: declared!.map((n) => (n! % 13) + 1) }),
  ).toBe(false);
  await last.commit();
  const over = await reach(game, (_, v) => !!v.table.result);
  expect(
    await over.check({
      result: { points: over.honest.view.table.tricks },
    }),
  ).toBe(false);
});
