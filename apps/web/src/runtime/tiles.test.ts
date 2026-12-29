import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { expect, test } from 'vitest';
import { faceOf, okey, tiles } from '@masa/game-okey';
import type { OkeyAction, OkeyView, OkeyViewEvent } from '@masa/game-okey';
import type { Start } from '@masa/lobby';
import { Storage } from '@masa/storage';
import { Deal, deal, forge } from './dealer.test-helper';
import { tableOf } from './port';
import type { Intent, Proposal } from './port';
import { terms } from './rules';

test('empty chairs get bots, and two people sit opposite each other', () => {
  const at = (people: number) => {
    const { order, bots } = new Deal('okey', people).ports[0]!.table;
    return { order, bots };
  };
  expect(at(2)).toEqual({ order: [0, 7, 1, 6], bots: [7, 6] });
  expect(at(3)).toEqual({ order: [0, 1, 2, 7], bots: [7] });
  expect(at(4)).toEqual({ order: [0, 1, 2, 3], bots: [] });
  // The dealer comes first, also if the numbers in the room have gaps.
  const seats = [2, 5, 7];
  const signed = { ...terms('okey', 3), authority: 5 } as unknown as Start;
  const table = tableOf(signed, 2, seats, new Storage(new IDBFactory()))!;
  expect(table.order).toEqual([5, 7, 2, 6]);
  expect(tableOf(signed, 2, [2, 5, 7, 1, 0], table.storage)).toBeNull();
});

test.each([2, 3, 4])(
  'honest matches with %i people pass every check',
  async (people) => {
    const game = await deal('okey', people, people - 1);
    const seen = new Set<string>();
    while (!game.table.end) {
      const { action, actor } = await game.step();
      seen.add(action.type);
      const { bots, order } = game.ports[0]!.table;
      if (bots.includes(order[actor]!)) expect(action.type).not.toBe('deal');
    }
    for (const type of ['draw', 'take', 'discard', 'finish', 'deal'])
      expect(seen).toContain(type);
    const tables = game.ports.map(({ view }) => JSON.stringify(view!.table));
    expect(new Set(tables).size).toBe(1);
  },
  60000,
);

test('nobody gets another hand, the stock or where a drawn tile came from', async () => {
  const game = await deal('okey', 3);
  for (let i = 0; i < 40 && !game.table.result; i++) {
    const before = game.ports.map(({ view }) => view!.hand);
    const { action, actor } = await game.step();
    for (const port of game.ports) {
      const event = port.events[0] as OkeyViewEvent;
      expect(Object.keys(port.view!).sort()).toEqual(
        ['hand', 'kind', 'seat', 'table'].sort(),
      );
      if (action.type === 'draw' && actor !== port.seat)
        expect(event.drawn).toBeNull();
      if (actor !== port.seat)
        expect(port.view!.hand).toEqual(before[port.table.me]);
    }
  }
});

test('a guest refuses what does not follow from the move', async () => {
  const game = await deal('okey', 2);
  const signed = await game.sign(game.ports[0]!, {
    type: 'discard',
    tile: game.ports[0]!.view!.hand[0]!,
  });
  const entry = (await game.entry(signed.intent, signed.opening))!;
  const honest = entry.detail(1);
  const guest = game.ports[1]!;
  const check = async (
    table: Partial<OkeyView['table']>,
    event: Partial<OkeyViewEvent> = {},
    intent = signed.intent,
  ) => {
    const forged = { ...honest.view.table, ...table };
    const view = { ...honest.view, table: forged };
    const happened = { ...honest.event!, table: forged, ...event };
    const sent = await forge('okey', game.at, entry.body, view, happened);
    return guest.check(game.at, sent.entry, intent, sent.detail);
  };
  const { table } = honest.view;
  expect(await check({})).toBe(true);
  expect(await check({ turn: 2 })).toBe(false);
  expect(await check({ stock: table.stock - 1 })).toBe(false);
  expect(await check({ scores: [20, 19, 19, 19] })).toBe(false);
  expect(await check({ indicator: honest.view.hand[0]! })).toBe(false);
  expect(await check({ indicator: 104 })).toBe(false);
  expect(await check({}, { drawn: 5 })).toBe(false);
  expect(await check({}, { hand: honest.view.hand })).toBe(false);
  // Without a signed move only a bot can have done something.
  expect(await check({}, {}, null)).toBe(false);
  // The tile that was thrown lies in the hand of this guest.
  const [own] = honest.view.hand as [number];
  expect(
    await check(
      { discards: [[own], [], [], []] },
      { action: { type: 'discard', tile: own } },
    ),
  ).toBe(false);
});

test('a bot neither deals nor gives up, and nobody plays for it', async () => {
  const game = await deal('okey', 2);
  // The first player may show the indicator before throwing.
  while (game.table.turn === 0) await game.step();
  const guest = game.ports[1]!;
  const entry = (await game.entry())!;
  const { view, event } = entry.detail(1);
  const table = {
    ...game.table,
    phase: 'over' as const,
    end: { reason: 'resignation' as const, winners: [0, 2, 3] },
  };
  const body = {
    ...entry.body,
    result: { winners: [0, 1, 6] },
  } as unknown as Proposal;
  const sent = await forge(
    'okey',
    game.at,
    body,
    { ...view, table },
    { ...event!, table, action: { type: 'resign' }, drawn: null },
  );
  expect(await guest.check(game.at, sent.entry, null, sent.detail)).toBe(false);
  // A person cannot throw or draw in the place of a bot.
  const { intent, opening } = await game.sign(guest, { type: 'draw' });
  expect(await game.entry(intent, opening)).toBeNull();
});

test('two guests cannot be shown different tables for one entry', async () => {
  const game = new Deal('okey', 3);
  const { at } = game;
  const entry = (await game.entry())!;
  const { view } = entry.detail(1);
  const free = Array.from({ length: 104 }, (_, tile) => tile).find(
    (tile) => tile !== view.table.indicator && !view.hand.includes(tile),
  )!;
  const other = { ...view, table: { ...view.table, indicator: free } };
  const sent = await forge('okey', at, entry.body, other, null);
  const guest = game.ports[1]!;
  // The deal is possible, but the others vote on an entry for another table.
  expect(await guest.check(at, sent.entry, null, sent.detail)).toBe(true);
  expect(await guest.check(at, entry.body, null, sent.detail)).toBe(false);
  const { common } = entry.detail(1);
  const mixed = { ...(sent.detail as Detail), common } as never;
  expect(await guest.check(at, entry.body, null, mixed)).toBe(false);
});

test('a bot cannot show or finish with a tile that the guest holds', async () => {
  // A bot begins, and the guest is to hold the other copy of the indicator.
  let game = await deal('okey', 2, 1);
  const twin = () => (game.table.indicator + 52) % 104;
  while (!game.ports[1]!.view!.hand.includes(twin()))
    game = await deal('okey', 2, 1);
  const guest = game.ports[1]!;
  const view = guest.view!;
  const act = async (action: OkeyAction, own: OkeyView) => {
    const hands = own.table.sizes.map((size, seat) =>
      seat === own.seat
        ? own.hand
        : action.type === 'finish' && seat === 1
          ? [...action.sets.flat(), action.tile].sort((a, b) => a - b)
          : Array<number>(size).fill(seat === 1 ? twin() : 105),
    );
    const next = okey.decide(
      { kind: 'full', table: own.table, hands, stock: [105] },
      action,
      { actor: own.table.players[1]! },
      null,
    );
    if (!next.ok) throw new Error(next.code);
    const { table } = next.value;
    const event = { ...next.value, kind: 'view', actor: 1, action };
    const seen = { ...event, table, drawn: null, hand: null } as never;
    const body = { event: '', result: null } as unknown as Proposal;
    const sent = await forge(
      'okey',
      game.at,
      body,
      okey.reduceView(own, seen, 0),
      seen,
    );
    return guest.check(game.at, sent.entry, null, sent.detail);
  };
  expect(game.table.turn).toBe(1);
  expect(await act({ type: 'show' }, view)).toBe(false);
  // The same move is possible if the guest does not hold that tile.
  const spare = Array.from({ length: 104 }, (_, tile) => tile).find(
    (tile) => !view.hand.includes(tile) && tile !== view.table.indicator,
  )!;
  const without = view.hand
    .map((tile) => (tile === twin() ? spare : tile))
    .sort((a, b) => a - b);
  guest.view = { ...view, hand: without };
  expect(await act({ type: 'show' }, guest.view)).toBe(true);
  // Seven pairs that this guest sees nowhere, and a last tile.
  const pairs = Array.from({ length: 52 }, (_, face) => [face, face + 52])
    .filter((pair) =>
      pair.every(
        (tile) => !view.hand.includes(tile) && tile !== view.table.indicator,
      ),
    )
    .slice(0, 8);
  guest.view = view;
  const finish = (tile: number) =>
    act({ type: 'finish', tile, sets: pairs.slice(0, 7) }, view);
  expect(await finish(pairs[7]![0]!)).toBe(true);
  expect(await finish(view.hand[0]!)).toBe(false);
});

test('a guest checks the colour multiplier on a finish', async () => {
  const game = new Deal('okey', 2, 0, { points: 20, colour: 'yes' });
  const guest = game.ports[1]!;
  const sets = [
    [0, 1, 2, 3],
    [17, 18, 19, 20],
    [9, 22, 35],
    [11, 24, 37],
  ];
  const tile = 40;
  const indicator = faceOf('black', 8);
  const hand = [...sets.flat(), tile];
  const rest = tiles.filter((id) => id !== indicator && !hand.includes(id));
  const order = [...hand, ...rest.slice(0, 42), indicator, ...rest.slice(42)];
  const players = guest.table.order.map((seat) => 'seat-' + seat);
  const before = okey.create(
    { players, options: { points: 20, colour: 'yes' } },
    order,
  );
  const viewer = { kind: 'player', playerId: players[2]! } as const;
  guest.view = okey.project(before, viewer);
  const at = { ...game.at, revision: 2 };
  for (const colour of ['yes', 'no'] as const) {
    const state = {
      ...before,
      table: { ...before.table, options: { points: 20 as const, colour } },
    };
    const result = okey.decide(
      state,
      { type: 'finish', sets, tile },
      { actor: players[0]! },
      null,
    );
    if (!result.ok) throw new Error(result.code);
    const event = okey.projectEvent(
      {
        ...result.value,
        table: { ...result.value.table, options: before.table.options! },
      },
      viewer,
    );
    const view = okey.reduceView(guest.view, event, 0);
    const sent = await forge(
      'okey',
      at,
      { event: '', result: null } as Proposal,
      view,
      event,
    );
    expect(
      await guest.check(at, sent.entry, { seat: 0 } as Intent, sent.detail),
    ).toBe(colour === 'yes');
  }
});
