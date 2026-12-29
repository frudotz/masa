import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import {
  batak,
  type BatakView,
  type BatakAction,
  type BatakViewEvent,
} from '@masa/game-batak';
import { Deal, deal, forge } from './dealer.test-helper';
import type { Intent } from './port';
import { choose } from './rules';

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
    const forged = { ...honest.view.table, ...table };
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
