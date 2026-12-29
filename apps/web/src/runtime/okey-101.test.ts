import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import {
  chooseAction,
  isOkey,
  okey101,
  okeyFace,
  tiles,
} from '@masa/game-okey-101';
import type {
  Okey101Action,
  Okey101State,
  Okey101View,
  Okey101ViewEvent,
} from '@masa/game-okey-101';
import { deal, forge } from './dealer.test-helper';
import { Deal } from './dealer.test-helper';
import { canCost, track } from './okey-101';
import type { Proposal } from './port';
import { legal, variant } from './rules';
import { think } from './think';

type Game = Deal<'okey-101'>;
type Table = Okey101View['table'];
type Next = Awaited<ReturnType<Game['propose']>>;

/** Lets guest 1 judge the honest next entry with some of it changed. */
async function judge(
  game: Game,
  { body, detail, intent }: Next,
  table: Partial<Table> = {},
  event: Partial<Okey101ViewEvent> = {},
  by = intent,
) {
  const honest = detail(1);
  const forged = { ...honest.view.table, ...table };
  const happened = { ...honest.event!, table: forged, ...event };
  const view = {
    ...honest.view,
    table: forged,
    ...(event.hand ? { hand: event.hand } : {}),
  };
  const result = forged.end
    ? {
        winners: forged.end.winners
          .map((i) => game.ports[1]!.table.order[i]!)
          .sort((a, b) => a - b),
      }
    : null;
  const sent = await forge(
    'okey-101',
    game.at,
    { ...body, result } as Proposal,
    view,
    happened,
  );
  return game.ports[1]!.check(game.at, sent.entry, by, sent.detail);
}
/** A move of seat 1, a bot at a table of two, that only the rules and the dealer have judged. */
async function played(game: Game, action: Okey101Action, claims: number[]) {
  const guest = game.ports[1]!;
  const view = guest.view!;
  const hands = view.table.sizes.map((size, seat) =>
    seat === view.seat
      ? view.hand
      : seat === 1
        ? [...claims, ...Array<number>(size - claims.length).fill(-1)]
        : Array<number>(size).fill(-1),
  );
  const state: Okey101State = {
    kind: 'full',
    table: view.table,
    hands,
    stock: Array<number>(view.table.stock).fill(-1),
  };
  const next = okey101.decide(
    state,
    action,
    { actor: view.table.players[1]! },
    null,
  );
  if (!next.ok) throw new Error(next.code);
  const { table } = next.value;
  const event = { kind: 'view', table, actor: 1, action, hand: null } as const;
  const sent = await forge(
    'okey-101',
    game.at,
    { event: '', result: null } as unknown as Proposal,
    okey101.reduceView(view, event, 0),
    event,
  );
  return guest.check(game.at, sent.entry, null, sent.detail);
}

test.each([2, 3, 4])(
  'honest matches with %i people pass every check',
  async (people) => {
    const game = await deal('okey-101', people, people - 1);
    const seen = new Set<string>();
    while (!game.table.end) {
      const { action, actor } = await game.step();
      seen.add(action.type);
      const { bots, order } = game.ports[0]!.table;
      if (bots.includes(order[actor]!)) expect(action.type).not.toBe('deal');
    }
    for (const type of ['draw', 'take', 'lay', 'add', 'discard', 'deal'])
      expect(seen).toContain(type);
    const tables = game.ports.map(({ view }) => JSON.stringify(view!.table));
    expect(new Set(tables).size).toBe(1);
  },
  120000,
);

test.each(['solo', 'pairs'])(
  'nobody gets another rack, a partner’s neither, the pile or a drawn tile (%s)',
  async (form) => {
    const game = await deal('okey-101', 3, 0, { form, hands: 9, rising: 'no' });
    for (let i = 0; i < 80 && !game.table.result; i++) {
      const before = game.ports.map(({ view }) => view!.hand);
      const { actor } = await game.step();
      for (const port of game.ports) {
        const event = port.events[0] as Okey101ViewEvent;
        expect(Object.keys(port.view!).sort()).toEqual(
          ['hand', 'kind', 'seat', 'table'].sort(),
        );
        if (actor === port.seat) continue;
        expect(event.hand).toBeNull();
        expect(port.view!.hand).toEqual(before[port.table.me]);
      }
    }
  },
  60000,
);

const partners = { form: 'pairs', hands: 3, rising: 'no' };

test.each([
  [2, 'no'],
  [3, 'yes'],
  [4, 'yes'],
] as const)(
  'honest matches of partners with %i people, rising %s',
  async (people, rising) => {
    const game = await deal('okey-101', people, people - 1, {
      ...partners,
      rising,
    });
    while (!game.table.end) await game.step();
    const tables = game.ports.map(({ view }) => JSON.stringify(view!.table));
    expect(new Set(tables).size).toBe(1);
    const { winners } = game.table.end as Okey101View['table']['end'] & object;
    const side = (seat: number) =>
      game.table.scores[seat]! + game.table.scores[(seat + 2) % 4]!;
    expect(winners).toEqual(
      side(0) === side(1) ? [0, 1, 2, 3] : side(0) < side(1) ? [0, 2] : [1, 3],
    );
  },
  120000,
);

test('a guest of partners refuses a charged partner and one winner alone', async () => {
  let checked = false;
  for (let i = 0; i < 12 && !checked; i++) {
    const game = await deal('okey-101', 2, i % 4, partners);
    while (!game.table.end && !checked) {
      const next = await game.propose();
      const { table } = next.detail(1).view;
      const { result, scores, end } = table;
      if (result?.winner != null && !game.table.result) {
        const spared = (result.winner + 2) % 4;
        expect(result.points[spared]).toBe(table.fines[spared]);
        for (const by of [-101, 1, 202]) {
          const points = result.points.with(
            spared,
            result.points[spared]! + by,
          );
          const sum = scores.with(spared, scores[spared]! + by);
          expect(
            await judge(game, next, {
              result: { ...result, points },
              scores: sum,
            }),
          ).toBe(false);
        }
        if (end) {
          const lowest = scores.indexOf(Math.min(...scores));
          expect(
            await judge(game, next, { end: { ...end, winners: [lowest] } }),
          ).toBe(false);
          checked = true;
        }
      }
      expect(next.answers).toEqual([true]);
      await next.commit();
    }
  }
  expect(checked).toBe(true);
}, 120000);

test('a guest refuses what does not follow from the move', async () => {
  const game = await deal('okey-101', 2);
  const next = await game.propose();
  const { table, hand } = next.detail(1).view;
  const say = (change: Partial<Table>, event: Partial<Okey101ViewEvent> = {}) =>
    judge(game, next, change, event);
  expect(await say({})).toBe(true);
  for (const change of [
    { turn: 2 },
    { stock: table.stock - 1 },
    { sizes: [21, 20, 21, 21] },
    { fines: [0, 0, 101, 0] },
    { fines: [101, 0, 0, 0] },
    { modes: [null, null, 'sets', null] },
    { scores: [0, 0, 5, 0] },
    { hand: 2 },
    { handLimit: 1 },
    { mustDiscard: true },
    { firstOpening: true },
    { indicator: hand[0]! },
    { indicator: 104 },
    { rows: [{ tiles: [0, 1, 2], faces: [0, 1, 2], owner: 0 }] },
  ] as Partial<Table>[])
    expect(await say(change), JSON.stringify(change)).toBe(false);
  expect(await say({}, { hand })).toBe(false);
  // Without a signed move only a bot can have done something.
  expect(await judge(game, next, {}, {}, null)).toBe(false);
  // The tile that was thrown lies in the hand of this guest.
  const own = hand[0]!;
  const action = { type: 'discard', tile: own } as const;
  expect(await say({ discards: [[own], [], [], []] }, { action })).toBe(false);
});

test('the own rack follows from the own move', async () => {
  const game = await deal('okey-101', 2);
  while (game.table.turn !== game.ports[1]!.seat || game.table.phase !== 'draw')
    await game.step();
  const guest = game.ports[1]!;
  const { intent, opening } = await game.sign(guest, { type: 'draw' });
  const next = { ...(await game.entry(intent, opening))!, intent };
  const { hand, table } = next.detail(1).view;
  const old = guest.view!.hand;
  const drawn = hand.find((tile) => !old.includes(tile))!;
  const say = (own: number[]) =>
    judge(game, next, {}, { hand: [...own].sort((a, b) => a - b) });
  expect(await say([...hand])).toBe(true);
  // Another tile from the pile is the dealer's word, one that lies on the table is not.
  const thrown = table.discards.flat()[0]!;
  expect(await say([...old, thrown])).toBe(false);
  expect(await say([...old, table.indicator])).toBe(false);
  const other = tiles.find(
    (tile) =>
      !hand.includes(tile) &&
      tile !== table.indicator &&
      !table.discards.flat().includes(tile),
  )!;
  // Nor may a tile of the rack change on the way.
  expect(await say([...old.slice(1), drawn, other])).toBe(false);
});

test('a bot neither deals nor gives up, and nobody plays for it', async () => {
  const game = await deal('okey-101', 2);
  while (game.table.turn === 0) await game.step();
  const next = await game.propose();
  const end = { reason: 'resignation' as const, winners: [0, 2, 3] };
  expect(
    await judge(
      game,
      next,
      { ...game.table, phase: 'over', end },
      { action: { type: 'resign' } },
    ),
  ).toBe(false);
  const { intent, opening } = await game.sign(game.ports[1]!, { type: 'draw' });
  expect(await game.entry(intent, opening)).toBeNull();
});

test('a bot cannot lay, add or throw a tile that lies elsewhere', async () => {
  const game = await deal('okey-101', 2, 1);
  const guest = game.ports[1]!;
  const honest = guest.view!;
  const { indicator } = honest.table;
  const wild = okeyFace(indicator);
  const free = tiles.filter(
    (tile) =>
      tile < 104 &&
      tile !== indicator &&
      tile % 52 !== wild &&
      !honest.hand.includes(tile),
  );
  // Five pairs that this guest sees nowhere.
  const pairs = free
    .filter((tile) => tile < 52 && free.includes(tile + 52))
    .slice(0, 5)
    .map((tile) => ({ tiles: [tile, tile + 52], faces: [tile, tile] }));
  const used = pairs.flatMap((pair) => pair.tiles);
  guest.view = {
    ...honest,
    table: { ...honest.table, mustDiscard: false },
  };
  const lay = (melds: typeof pairs) =>
    played(
      game,
      { type: 'lay', melds },
      melds.flatMap((meld) => meld.tiles),
    );
  expect(await lay(pairs)).toBe(true);
  // One of them stands on the rack of the guest.
  const own = honest.hand.find(
    (tile) => tile < 104 && tile % 52 !== wild && !used.includes(tile),
  )!;
  const twin = (own + 52) % 104;
  expect(
    await lay([
      ...pairs.slice(1),
      { tiles: [own, twin], faces: [own % 52, own % 52] },
    ]),
  ).toBe(false);
  expect(await played(game, { type: 'discard', tile: own }, [own])).toBe(false);
  expect(
    await played(game, { type: 'discard', tile: indicator }, [indicator]),
  ).toBe(false);
  // Added to a row.
  const run = free.find(
    (tile) =>
      tile % 13 < 9 &&
      [1, 2, 3].every((by) => free.includes(tile + by)) &&
      tile < 52,
  )!;
  const row = {
    tiles: [run, run + 1, run + 2],
    faces: [run, run + 1, run + 2],
    owner: 0,
  };
  const opened = {
    ...honest.table,
    mustDiscard: false,
    rows: [row],
    modes: ['sets', 'sets', null, null] as const,
  };
  guest.view = { ...honest, table: opened };
  const add = (tile: number) =>
    played(game, { type: 'add', row: 0, tile, face: run + 3 }, [tile]);
  expect(await add(run + 3)).toBe(true);
  guest.view = {
    ...honest,
    table: { ...opened, discards: [[], [], [], [run + 3]] },
  };
  expect(await add(run + 3)).toBe(false);
});

test('an okey that somebody took from the table stays on that rack', () => {
  const move = (action: Okey101Action, actor: number) =>
    ({ action, actor }) as Okey101ViewEvent;
  const swap = { type: 'swap', row: 0, tile: 3, joker: 40 } as const;
  let racks = track(new Map(), move(swap, 2));
  expect([...racks]).toEqual([[40, 2]]);
  racks = track(racks, move({ type: 'draw' }, 3));
  expect(racks.get(40)).toBe(2);
  // Used again at once, or thrown, it is no longer there.
  const add = { type: 'add', row: 1, tile: 40, face: 9 } as const;
  expect(track(racks, move(add, 2)).size).toBe(0);
  expect(track(racks, move({ type: 'discard', tile: 40 }, 2)).size).toBe(0);
  const take = { type: 'take', moves: [swap, add] } as const;
  expect(track(new Map(), move(take, 1)).size).toBe(0);
  expect(track(racks, move({ type: 'deal' }, 0)).size).toBe(0);
});

test('nobody else plays an okey that everybody saw another player take', async () => {
  const game = await deal('okey-101', 2);
  const guest = game.ports[1]!;
  const honest = guest.view!;
  const wild = okeyFace(honest.table.indicator);
  const joker = [wild, wild + 52].find((tile) => !honest.hand.includes(tile));
  if (joker === undefined) return;
  // Seat 0 took it, and now seat 1 throws it.
  guest.view = {
    ...honest,
    table: { ...honest.table, turn: 1, phase: 'discard' },
  };
  const discard = { type: 'discard', tile: joker } as const;
  expect(await played(game, discard, [joker])).toBe(true);
  Object.assign(guest, { racks: new Map([[joker, 0]]) });
  expect(await played(game, discard, [joker])).toBe(false);
  Object.assign(guest, { racks: new Map([[joker, 1]]) });
  expect(await played(game, discard, [joker])).toBe(true);
});

test('what a closed rack can cost', () => {
  expect(canCost(0, 0, [], [1, 2])).toBe(true);
  expect(canCost(3, 2, [], [1, 2, 9])).toBe(true);
  expect(canCost(4, 2, [], [1, 2, 9])).toBe(false);
  expect(canCost(3, 3, [], [1, 2, 9])).toBe(false);
  expect(canCost(103, 2, [101], [1, 2, 9])).toBe(true);
  expect(canCost(12, 2, [101], [1, 2, 9])).toBe(false);
  expect(canCost(101, 0, [101], [1])).toBe(false);
  expect(canCost(-1, 1, [], [1])).toBe(false);
  expect(canCost(1.5, 1, [], [1])).toBe(false);
});

test('a counted hand: what a guest checks, and what stays the word of the dealer', async () => {
  const checked = new Set<string>();
  const wanted = [
    ...['winner', 'own', 'closed', 'opened', 'last hand'],
    'another sum',
  ];
  for (let i = 0; i < 12 && checked.size < wanted.length; i++) {
    const game = await deal('okey-101', 2, i % 4);
    while (!game.table.end) {
      const next = await game.propose();
      const { view } = next.detail(1);
      const { table } = view;
      const { result, scores, end } = table;
      if (result && result.reason !== 'all-pairs' && !game.table.result) {
        const { points } = result;
        const say = (seat: number, by: number) => {
          const changed = points.with(seat, points[seat]! + by);
          const sum = scores.with(seat, scores[seat]! + by);
          const best = Math.min(...sum);
          const winners = sum.flatMap((score, k) => (score === best ? k : []));
          return judge(game, next, {
            result: { ...result, points: changed },
            scores: sum,
            end: end && { ...end, winners },
          });
        };
        for (let seat = 0; seat < 4; seat++) {
          const kind =
            seat === result.winner
              ? 'winner'
              : seat === view.seat
                ? 'own'
                : table.modes[seat]
                  ? 'opened'
                  : 'closed';
          if (kind !== 'opened') {
            for (const by of [-101, -1, 1, 101])
              expect(await say(seat, by), kind).toBe(false);
          } else {
            // The rack stays closed, so another possible sum passes. An impossible one does not.
            const charge = points[seat]! - table.fines[seat]!;
            expect(await say(seat, -charge - 1)).toBe(false);
            expect(await say(seat, 5000)).toBe(false);
            // Text and lists count as numbers in a subtraction, but join in a sum.
            for (const odd of [String(points[seat]), [points[seat]]]) {
              const before = scores[seat]! - points[seat]!;
              const joined = (before + (odd as string)) as unknown as number;
              expect(
                await judge(game, next, {
                  result: {
                    ...result,
                    points: points.with(seat, odd as never),
                  },
                  scores: scores.with(seat, joined),
                }),
              ).toBe(false);
            }
            if (table.sizes[seat]! > 3 && charge > 20) {
              const near = await Promise.all(
                [-4, -2, 2, 4].map((by) => say(seat, by)),
              );
              // Late in a hand so few tiles are unseen that there may be no other sum.
              if (near.includes(true)) checked.add('another sum');
            }
          }
          checked.add(kind);
        }
        // Points and scores have to agree, and so has the end of the match.
        expect(await judge(game, next, { scores: scores.with(0, 1e4) })).toBe(
          false,
        );
        expect(
          await judge(game, next, {
            result: { ...result, reason: 'all-pairs', points: [0, 0, 0, 0] },
          }),
        ).toBe(false);
        if (end) {
          const loser = scores.indexOf(Math.max(...scores));
          expect(
            await judge(game, next, { end: { ...end, winners: [loser] } }),
          ).toBe(false);
          checked.add('last hand');
        }
      }
      expect(next.answers).toEqual([true]);
      await next.commit();
    }
  }
  expect([...checked].sort()).toEqual([...wanted].sort());
}, 120000);

test('the snapshot lists the short moves, and the rules judge what is laid', async () => {
  const game = await deal('okey-101', 4);
  const seen = new Set<string>();
  for (let i = 0; i < 400 && !game.table.end; i++) {
    const { turn, phase } = game.table;
    const { view } = game.ports[turn]!;
    const action = chooseAction(view!)!;
    const listed = legal(view!, turn).some(
      (item) => JSON.stringify(item) === JSON.stringify(action),
    );
    const laid = ['lay', 'add', 'swap', 'take'].includes(action.type);
    expect(listed).toBe(!laid);
    if (laid) {
      seen.add(action.type);
      expect(variant(view!, turn, action)).toBe(true);
      expect(variant(view!, (turn + 1) % 4, action)).toBe(false);
    }
    if (phase !== 'over') expect(await think(view!, turn)).toEqual(action);
    await game.step();
  }
  expect(seen).toContain('lay');
  expect(isOkey(47, 47)).toBe(true);
}, 60000);

test('a guest rejects a later opening below the signed rising minimum', async () => {
  const game = new Deal('okey-101', 2, 0, {
    form: 'solo',
    hands: 9,
    rising: 'yes',
  });
  const guest = game.ports[1]!;
  const melds = [
    [10, 11, 12],
    [9, 22, 35],
    [4, 5, 6, 7, 8],
  ].map((tiles) => ({
    tiles,
    faces: tiles,
  }));
  const claimed = melds.flatMap(({ tiles }) => tiles);
  const firstRows = melds.map(({ tiles, faces }) => ({
    tiles: tiles.map((tile) => tile + 52),
    faces,
    owner: 3,
  }));
  const players = guest.table.order.map((seat) => 'seat-' + seat);
  const order = [
    ...claimed,
    ...tiles.filter((tile) => !claimed.includes(tile)),
  ];
  const created = okey101.create(
    { players, options: { form: 'solo', hands: 9, rising: 'yes' } },
    order,
  );
  const seen = new Set([
    ...claimed,
    ...firstRows.flatMap(({ tiles }) => tiles),
    46,
    3,
  ]);
  const other = tiles.filter((tile) => !seen.has(tile));
  const state: Okey101State = {
    ...created,
    table: {
      ...created.table,
      indicator: 46,
      turn: 1,
      mustDiscard: false,
      openings: { sets: 102, pairs: 5 },
      modes: [null, null, null, 'sets'],
      rows: firstRows,
      sizes: [21, 22, 21, 10],
    },
    hands: [
      other.slice(0, 21),
      [...claimed, ...other.slice(21, 32)],
      other.slice(32, 53),
      other.slice(53, 63),
    ],
  };
  const viewer = { kind: 'player', playerId: players[2]! } as const;
  guest.view = okey101.project(state, viewer);
  expect(
    await played(
      game,
      {
        type: 'lay',
        melds: [
          melds[0]!,
          melds[1]!,
          { tiles: [3, 4, 5, 6, 7, 8], faces: [3, 4, 5, 6, 7, 8] },
        ],
      },
      [...claimed, 3],
    ),
  ).toBe(true);

  const fixed: Okey101State = {
    ...state,
    table: { ...state.table, openings: { sets: 101, pairs: 5 } },
  };
  const result = okey101.decide(
    fixed,
    { type: 'lay', melds },
    { actor: players[1]! },
    null,
  );
  if (!result.ok) throw new Error(result.code);
  const event = okey101.projectEvent(result.value, viewer);
  const sent = await forge(
    'okey-101',
    game.at,
    { event: '', result: null } as Proposal,
    okey101.reduceView(guest.view, event, 0),
    event,
  );
  expect(await guest.check(game.at, sent.entry, null, sent.detail)).toBe(false);
});
