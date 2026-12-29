import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { cardCount, isJack, pisti, rankOf } from '@masa/game-pisti';
import type { PistiView, PistiViewEvent } from '@masa/game-pisti';
import { Deal, deal, forge } from './dealer.test-helper';
import type { Intent, Proposal } from './port';
import { choose } from './rules';

const pack = Array.from({ length: cardCount }, (_, card) => card);
type Game = Awaited<ReturnType<typeof deal<'pisti'>>>;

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
    table: Partial<PistiView['table']>,
    event: Partial<PistiViewEvent> = {},
    view: Partial<PistiView> = {},
    who = intent,
  ) => {
    const forged = { ...honest.view.table, ...table };
    const happened = honest.event && {
      ...honest.event,
      table: forged,
      ...event,
    };
    const sent = await forge(
      'pisti',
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
  isIt: (event: PistiViewEvent, view: PistiView, before: PistiView) => boolean,
) {
  for (;;) {
    const entry = await next(game);
    const { event, view } = entry.honest;
    if (event && isIt(event, view, game.ports[1]!.view!)) return entry;
    await entry.commit();
    if (game.table.end) throw new Error('Match over');
  }
}

test('two people play alone, and three get one bot', () => {
  const at = (people: number) => {
    const { order, bots } = new Deal('pisti', people).ports[0]!.table;
    return { order, bots };
  };
  expect(at(2)).toEqual({ order: [0, 1], bots: [] });
  expect(at(3)).toEqual({ order: [0, 1, 2, 7], bots: [7] });
  expect(at(4)).toEqual({ order: [0, 1, 2, 3], bots: [] });
});

test.each([2, 3, 4])(
  'honest matches with %i people pass every check',
  async (people) => {
    const game = await deal('pisti', people, people - 1);
    const kinds = new Set<string>();
    while (!game.table.end) {
      const { action, actor, pisti: bonus } = await game.step();
      kinds.add(action.type);
      if (bonus) kinds.add('pişti');
      const { bots, order } = game.ports[0]!.table;
      if (bots.includes(order[actor]!)) expect(action.type).toBe('play');
    }
    expect([...kinds].sort()).toEqual(['deal', 'pişti', 'play']);
    const tables = game.ports.map(({ view }) => JSON.stringify(view!.table));
    expect(new Set(tables).size).toBe(1);
    // Equal scores at the end share the win.
    const [one, two] = game.table.scores;
    const sides = one === two ? 2 : 1;
    expect(game.table.end.winners).toHaveLength(sides * (people === 2 ? 1 : 2));
  },
  60000,
);

test('a guest gets the own hand, and the centre only with the own side', async () => {
  const game = await deal('pisti', 4);
  let centre: readonly number[] = [];
  while (!game.table.result) {
    const { action, actor, captured } = await game.step();
    const views = game.ports.map(({ view }) => view!);
    const taker = views.find(({ known }) => known.length)?.seat ?? null;
    for (const [i, view] of views.entries()) {
      const event = game.ports[i]!.events[0] as PistiViewEvent;
      expect(Object.keys(view).sort()).toEqual(
        ['hand', 'kind', 'known', 'seat', 'table'].sort(),
      );
      const ally = view.seat! % 2 === actor % 2;
      if (!ally) expect([event.captured, event.revealed]).toEqual([[], []]);
      if (i === 0) expect(event.captured).toEqual(captured);
      if (taker !== null && view.seat! % 2 !== taker % 2)
        expect(view.known).toEqual([]);
      if (view.known.length) centre = view.known;
      // Nothing that is still hidden stands in the public table.
      if (view.table.result) continue;
      const open = JSON.stringify(view.table.faceUp);
      for (const other of views)
        for (const card of [...other.hand, ...other.known])
          expect(JSON.parse(open)).not.toContain(card);
    }
    expect(action.type).toBe('play');
  }
  expect(centre).toHaveLength(3);
});

test('a guest refuses a deal that cannot be one', async () => {
  const game = new Deal('pisti', 2);
  const { check, honest } = await next(game);
  const { table, hand } = honest.view;
  const free = pack.filter(
    (card) => !hand.includes(card) && card !== table.pileTop,
  );
  expect(await check({})).toBe(true);
  const turned = (card: number) => check({ pileTop: card, faceUp: [card] });
  expect(await turned(free.find((card) => !isJack(card))!)).toBe(true);
  expect(await turned(free.find(isJack)!)).toBe(false);
  expect(await turned(hand[0]!)).toBe(false);
  expect(await turned(52)).toBe(false);
  expect(await check({ faceUp: [free[0]!] })).toBe(false);
  expect(await check({ turn: 1 })).toBe(false);
  expect(await check({ target: 10 })).toBe(false);
  expect(await check({ stock: 39 })).toBe(false);
  expect(await check({ scores: [1, 0] })).toBe(false);
  expect(await check({}, {}, { known: free.slice(0, 3) })).toBe(false);
  expect(await check({}, {}, { hand: hand.slice(1) })).toBe(false);
});

test('a guest refuses what does not follow from a card', async () => {
  const game = await deal('pisti', 3);
  // Seat 0 or 2 adds a card, which guest 1 neither holds nor has seen.
  const { check, honest } = await reach(
    game,
    ({ actor, captured }, { table }) =>
      actor % 2 === 0 && !captured.length && table.pileSize > 1,
  );
  const { table, hand } = honest.view;
  const { actor, action } = honest.event!;
  if (action.type !== 'play') throw new Error('No card');
  expect(await check({})).toBe(true);
  expect(await check({ turn: actor })).toBe(false);
  expect(await check({ stock: table.stock - 1 })).toBe(false);
  expect(await check({ sizes: table.sizes.map(() => 3) })).toBe(false);
  expect(await check({ pileSize: table.pileSize + 1 })).toBe(false);
  expect(await check({ capturedCounts: [2, 0] })).toBe(false);
  expect(await check({ pistiCards: [[action.card], []] })).toBe(false);
  expect(await check({ scores: [10, 0] })).toBe(false);
  expect(await check({ lastCaptor: 1 - (table.lastCaptor ?? 0) })).toBe(false);
  expect(await check({}, { pisti: 10 })).toBe(false);
  expect(await check({}, { captured: [action.card] })).toBe(false);
  expect(await check({}, { revealed: [action.card] })).toBe(false);
  expect(await check({}, { hand })).toBe(false);
  expect(await check({}, {}, { hand: hand.slice(1) })).toBe(false);
  // Without a signed move only a bot can have done something.
  expect(await check({}, {}, {}, null)).toBe(false);
  // Cards that this guest holds, or that lay open before.
  const played = (card: number) =>
    check(
      { pileTop: card, faceUp: [...table.faceUp.slice(0, -1), card] },
      { action: { type: 'play', card } },
    );
  expect(await played(hand[0]!)).toBe(false);
  expect(await played(table.faceUp[0]!)).toBe(false);
});

test('a guest refuses a wrong capture, a wrong pişti and a wrong centre', async () => {
  // Guest 1 plays against seat 0, whose captures are not told.
  const game = await deal('pisti', 2);
  const theirs = await reach(
    game,
    ({ actor }, { table }) => actor === 0 && table.pileSize === 0,
  );
  const counts = theirs.honest.view.table.capturedCounts;
  expect(await theirs.check({})).toBe(true);
  expect(
    await theirs.check({ capturedCounts: [counts[0]! + 1, counts[1]!] }),
  ).toBe(false);
  expect(await theirs.check({ lastCaptor: 1 })).toBe(false);
  expect(
    await theirs.check({
      pileSize: 5,
      pileTop: theirs.honest.view.table.faceUp.at(-1)!,
    }),
  ).toBe(false);
  expect(await theirs.check({}, { captured: [1, 2] })).toBe(false);

  const other = await deal('pisti', 2, 1);
  // The first capture, by this guest, comes with the three cards of the centre.
  let first: Awaited<ReturnType<typeof next>> | null = null;
  for (let table = other; !first; table = await deal('pisti', 2, 1))
    first = await reach(
      table,
      ({ revealed }, { table }) =>
        revealed.length > 0 || table.capturedCounts[0]! > 0,
    ).then((entry) => (entry.honest.event!.revealed.length ? entry : null));
  const { view, event } = first.honest;
  const centre = event!.revealed;
  expect(centre).toHaveLength(3);
  const claim = (cards: readonly number[]) =>
    first.check(
      {},
      { revealed: cards, captured: [...cards, ...event!.captured.slice(3)] },
      { known: cards },
    );
  expect(await claim(centre)).toBe(true);
  expect(await claim(centre.slice(1))).toBe(false);
  // After the last of four cards the hand can be empty.
  const [own] = view.hand;
  if (own !== undefined)
    expect(await claim([own, ...centre.slice(1)])).toBe(false);
  expect(await claim([view.table.faceUp[0]!, ...centre.slice(1)])).toBe(false);
  expect(await claim([centre[0]!, centre[0]!, centre[1]!])).toBe(false);
  expect(await claim([])).toBe(false);
});

test('pişti cards are counted by the guest, too', async () => {
  const game = await deal('pisti', 4);
  const { check, honest } = await reach(game, ({ pisti: bonus }) => bonus > 0);
  const { pistiCards } = honest.view.table;
  const { pisti: bonus, action } = honest.event!;
  expect(action.type === 'play' && pistiCards.flat()).toContain(
    action.type === 'play' && action.card,
  );
  expect(bonus).toBe(
    action.type === 'play' && rankOf(action.card) === 11 ? 20 : 10,
  );
  expect(await check({})).toBe(true);
  expect(await check({}, { pisti: 30 - bonus })).toBe(false);
  expect(await check({ pistiCards: [[], []] })).toBe(false);
  expect(await check({ pistiCards: [...pistiCards].reverse() })).toBe(false);
});

test('a new batch cannot bring a card back', async () => {
  const game = await deal('pisti', 2);
  const { check, honest } = await reach(
    game,
    ({ action, hand }) => action.type === 'play' && hand !== null,
  );
  const { hand, table } = honest.view;
  const dealt = (cards: readonly number[]) =>
    check({}, { hand: cards }, { hand: cards });
  expect(await dealt(hand)).toBe(true);
  expect(await dealt([table.faceUp[2]!, ...hand.slice(1)])).toBe(false);
  expect(await dealt([hand[1]!, ...hand.slice(1)])).toBe(false);
  expect(await dealt(hand.slice(1))).toBe(false);
  expect(await check({}, { hand: null })).toBe(false);
});

test('at the end the open heaps and the score have to be the ones that were played', async () => {
  const game = await deal('pisti', 4);
  const { check, honest } = await reach(game, (_, { table }) => !!table.result);
  const { table } = honest.view;
  const result = table.result!;
  const claim = (changed: Partial<typeof result>) =>
    check({ result: { ...result, ...changed } });
  expect(await claim({})).toBe(true);
  expect(await claim({ points: [...result.points].reverse() })).toBe(
    result.points[0] === result.points[1],
  );
  expect(await claim({ majority: result.majority === 0 ? 1 : 0 })).toBe(false);
  expect(await check({ scores: table.scores.map((n) => n + 1) })).toBe(false);
  // A card changes its heap, or lies in both.
  const [a, b] = result.captured as [number[], number[]];
  const from = a.length ? [a.slice(1), [a[0]!, ...b]] : [[b[0]!], b.slice(1)];
  expect(await claim({ captured: from })).toBe(false);
  expect(await claim({ captured: [[...a.slice(1), b[0] ?? 0], b] })).toBe(
    false,
  );
  // Which side had the centre is known; which cards they were has to fit, too.
  const known = game.ports[1]!.view!.known;
  const hidden = result.captured
    .flat()
    .filter((card) => !table.faceUp.includes(card));
  expect(hidden).toHaveLength(3);
  if (known.length) expect(hidden).toEqual(known);
});

test('a bot neither deals nor gives up, and nobody plays for it', async () => {
  const game = await deal('pisti', 3);
  while (game.table.turn !== 3) await game.step();
  const { body, honest, check } = await next(game);
  expect(await check({})).toBe(true);
  const table = {
    ...game.table,
    phase: 'over' as const,
    end: { reason: 'resignation' as const, winners: [0, 2] },
  };
  const { view } = honest;
  const event = {
    ...honest.event!,
    table,
    action: { type: 'resign' as const },
    captured: [],
    pisti: 0,
    revealed: [],
    hand: null,
  };
  const sent = await forge(
    'pisti',
    game.at,
    { ...body, result: { winners: [0, 2] } } as unknown as Proposal,
    pisti.reduceView(game.ports[1]!.view!, event, 0),
    event,
  );
  const guest = game.ports[1]!;
  expect(await guest.check(game.at, sent.entry, null, sent.detail)).toBe(false);
  expect(view.seat).toBe(1);
  const card = guest.view!.hand[0]!;
  const { intent, opening } = await game.sign(guest, { type: 'play', card });
  expect(await game.entry(intent, opening)).toBeNull();
});

test('two guests cannot be shown different tables for one entry', async () => {
  const game = new Deal('pisti', 3);
  const { at } = game;
  const entry = (await game.entry())!;
  const { view, common } = entry.detail(1);
  const free = pack.find(
    (card) =>
      card !== view.table.pileTop && !view.hand.includes(card) && !isJack(card),
  )!;
  const table = { ...view.table, pileTop: free, faceUp: [free] };
  const sent = await forge('pisti', at, entry.body, { ...view, table }, null);
  const guest = game.ports[1]!;
  expect(await guest.check(at, sent.entry, null, sent.detail)).toBe(true);
  expect(await guest.check(at, entry.body, null, sent.detail)).toBe(false);
  const mixed = { ...(sent.detail as object), common } as never;
  expect(await guest.check(at, entry.body, null, mixed)).toBe(false);
});
