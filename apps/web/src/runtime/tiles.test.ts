import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { expect, test } from 'vitest';
import { hash } from '@masa/game-engine';
import type { Json } from '@masa/game-sdk';
import { chooseAction } from '@masa/game-okey';
import type { OkeyAction, OkeyView, OkeyViewEvent } from '@masa/game-okey';
import type { Position } from '@masa/network';
import type { Start } from '@masa/lobby';
import { Storage } from '@masa/storage';
import { tableOf } from './port';
import type { Intent, Proposal } from './port';
import { sha, terms } from './rules';
import { Tiles } from './tiles';

const start = 'masa-json-i1-sha256-v1:' + '0'.repeat(64);
type Detail = { view: OkeyView; event: OkeyViewEvent | null; digest: string };

/** The dealer in seat 0 of the room and its guests, without a network. */
class Deal {
  revision = 0;
  readonly ports: Tiles[];
  constructor(
    readonly people: number,
    first = 0,
  ) {
    const seats = Array.from({ length: people }, (_, seat) => seat);
    const signed = {
      ...terms('okey', first),
      match: 'm',
      room: 'r',
      authority: 0,
    } as unknown as Start;
    this.ports = seats.map(
      (me) =>
        new Tiles(tableOf(signed, me, seats, new Storage(new IDBFactory()))!),
    );
  }
  get at() {
    const members = this.ports.map(({ table }) => table.me);
    const revision = this.revision + 1;
    return { start, epoch: 1, revision, at: 1, members } as unknown as Position;
  }
  get table() {
    return this.ports[0]!.view!.table;
  }
  async sign(port: Tiles, action: OkeyAction) {
    const { payload, opening } = (await port.submit(this.at, action))!;
    const { epoch, revision } = this.at;
    const intent: Intent = {
      kind: 'ACTION',
      room: 'r',
      start,
      epoch,
      revision,
      previous: start,
      actionId: revision,
      seat: port.table.me,
      payload,
    };
    return { intent, opening: opening as Json };
  }
  async entry(intent: Intent = null, opening?: Json) {
    const { at, ports } = this;
    const [dealer] = ports as [Tiles];
    const decision = await dealer.decide(at, intent, opening);
    if (!decision) return null;
    const body = decision as unknown as Proposal;
    const { secret } = decision;
    const detail = (seat: number) =>
      dealer.detail(secret, seat) as unknown as Detail;
    const answers = await Promise.all(
      ports
        .slice(1)
        .map((port) =>
          port.check(at, body, intent, detail(port.table.me) as never),
        ),
    );
    const commit = async () => {
      for (const port of ports)
        await port.apply(
          at,
          body,
          intent,
          port === dealer ? secret : (detail(port.table.me) as never),
        );
      this.revision++;
    };
    return { body, answers, detail, commit };
  }
  /** One move: a bot's if one is on turn, and otherwise what a bot would do in that place. */
  async step(): Promise<OkeyViewEvent> {
    const own = await this.entry();
    if (own) {
      expect(own.answers.every(Boolean)).toBe(true);
      await own.commit();
    } else {
      const { phase, turn } = this.table;
      const port =
        phase === 'over'
          ? this.ports.at(-1)!
          : this.ports.find((item) => item.seat === turn)!;
      const action = chooseAction(port.view!)!;
      const { intent, opening } = await this.sign(port, action);
      const entry = (await this.entry(intent, opening))!;
      expect(entry.answers.every(Boolean), JSON.stringify(action)).toBe(true);
      await entry.commit();
    }
    return this.ports[0]!.events[0] as OkeyViewEvent;
  }
}
async function deal(people: number, first = 0) {
  const game = new Deal(people, first);
  const entry = (await game.entry())!;
  expect(entry.answers.every(Boolean)).toBe(true);
  await entry.commit();
  return game;
}

test('empty chairs get bots, and two people sit opposite each other', () => {
  const at = (people: number) => {
    const { order, bots } = new Deal(people).ports[0]!.table;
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
    const game = await deal(people, people - 1);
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
  const game = await deal(3);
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
  const game = await deal(2);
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
    const digest = await hash(sha, 'okey-view', [
      start,
      2,
      1,
      view,
      happened,
    ] as unknown as Json);
    const detail = { view, event: happened, digest };
    return guest.check(game.at, entry.body, intent, detail as never);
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
  const game = await deal(2);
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
  const forged = [
    { ...view, table },
    { ...event!, table, action: { type: 'resign' }, drawn: null },
  ];
  const digest = await hash(sha, 'okey-view', [
    start,
    game.at.revision,
    1,
    ...forged,
  ] as unknown as Json);
  const body = {
    ...entry.body,
    result: { winners: [0, 1, 6] },
  } as unknown as Proposal;
  expect(
    await guest.check(game.at, body, null, {
      view: forged[0],
      event: forged[1],
      digest,
    } as never),
  ).toBe(false);
  // A person cannot throw or draw in the place of a bot.
  const { intent, opening } = await game.sign(guest, { type: 'draw' });
  expect(await game.entry(intent, opening)).toBeNull();
});
