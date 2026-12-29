import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { expect, test } from 'vitest';
import { hash } from '@masa/game-engine';
import { colorCards } from '@masa/game-color-cards';
import type { Json } from '@masa/game-sdk';
import type {
  CardAction,
  CardView,
  CardViewEvent,
  CardState,
} from '@masa/game-color-cards';
import type { Position } from '@masa/network';
import { Storage } from '@masa/storage';
import { Cards } from './cards';
import { certified } from './dealer';
import type { Intent, Proposal, Table } from './port';
import { choose, sha, terms } from './rules';

const start = 'masa-json-i1-sha256-v1:' + '0'.repeat(64);
/** A dealer and its guests without a network. */
class Deal {
  revision = 0;
  readonly tables: Table[];
  readonly ports: Cards[];
  constructor(size: number, stack: 'yes' | 'no' = 'no') {
    const order = Array.from({ length: size }, (_, seat) => seat);
    this.tables = order.map((me) => ({
      game: 'color-cards',
      me,
      order,
      bots: [],
      first: 0,
      options: { stack },
      storage: new Storage(new IDBFactory()),
      start: {
        ...terms('color-cards', 0, { stack }),
        match: 'm',
        room: 'r',
        authority: 0,
      } as unknown as Table['start'],
    }));
    this.ports = this.tables.map((table) => new Cards(table));
  }
  get at() {
    const members = this.tables[0]!.order;
    const revision = this.revision + 1;
    return { start, epoch: 1, revision, at: 1, members } as Position;
  }
  view(seat: number) {
    return this.ports[seat]!.view as CardView;
  }
  async sign(seat: number, action: CardAction) {
    const { payload, opening } = (await this.ports[seat]!.submit(
      this.at,
      action,
    ))!;
    const { epoch, revision } = this.at;
    const intent: Intent = {
      kind: 'ACTION',
      room: 'r',
      start,
      epoch,
      revision,
      previous: start,
      actionId: revision,
      seat,
      payload,
    };
    return { intent, opening: opening as Json };
  }
  /** What each guest says to the entry. */
  async entry(intent: Intent = null, opening?: Json) {
    const { at, ports } = this;
    const decision = (await ports[0]!.decide(at, intent, opening))!;
    const body = decision as unknown as Proposal;
    const secret = decision.secret;
    const answers = await Promise.all(
      ports
        .slice(1)
        .map((port, i) =>
          port.check(at, body, intent, ports[0]!.detail(secret, i + 1)),
        ),
    );
    const commit = async () => {
      for (const [seat, port] of ports.entries())
        await port.apply(
          at,
          body,
          intent,
          seat === 0 ? secret : ports[0]!.detail(secret, seat),
        );
      this.revision++;
    };
    return { decision, body, answers, commit };
  }
  async play(seat: number, action: CardAction) {
    const { intent, opening } = await this.sign(seat, action);
    const { answers, commit } = await this.entry(intent, opening);
    expect(answers.every(Boolean), JSON.stringify(action)).toBe(true);
    await commit();
  }
}
async function deal(size: number) {
  const game = new Deal(size);
  await (await game.entry()).commit();
  return game;
}

test('honest deals pass, also with an empty stock and at the turn limit', async () => {
  const game = await deal(2);
  while (!game.view(0).table.end) {
    const { turn, afterDraw } = game.view(0).table;
    await game.play(turn, { type: afterDraw ? 'pass' : 'draw' });
  }
  expect(game.view(1).table.end?.reason).toBe('limit');
  for (const size of [2, 3, 6]) {
    // The first cards go to the hands, so that the later plays run out of stock.
    const next = await deal(size);
    for (let move = 0; !next.view(0).table.end; move++) {
      const { turn, afterDraw } = next.view(0).table;
      const action =
        move < 180
          ? ({ type: afterDraw ? 'pass' : 'draw' } as const)
          : (choose(next.view(turn), turn) as CardAction);
      await next.play(turn, action);
    }
  }
}, 60000);

test('an end that depends on hidden hands still names seats and points', async () => {
  const game = await deal(3);
  await game.play(0, { type: 'resign' });
  const [dealer, guest] = game.ports as [Cards, Cards, Cards];
  for (;;) {
    const { turn, afterDraw } = game.view(0).table;
    const { intent, opening } = await game.sign(turn, {
      type: afterDraw ? 'pass' : 'draw',
    });
    const { decision, body, answers, commit } = await game.entry(
      intent,
      opening,
    );
    const { view, event } = dealer.detail(decision.secret, 1) as unknown as {
      view: CardView;
      event: CardViewEvent;
    };
    const honest = view.table.end;
    if (!honest) {
      await commit();
      continue;
    }
    const check = async (change: object) => {
      const end = { ...honest, ...change } as typeof honest;
      const table = { ...view.table, end };
      const { at } = game;
      const forged = [
        { ...view, table },
        { ...event, table },
      ] as const;
      const value = [at.start, at.revision, 1, ...forged] as unknown as Json;
      const common = 'a'.repeat(64);
      const entry = {
        ...body,
        event: await certified(at, ...forged, common),
        result: { winners: [...end.winners].sort((a, b) => a - b) },
      } as Proposal;
      const digest = await hash(sha, 'card-view', value);
      const detail = { view: forged[0], event: forged[1], digest, common };
      return guest.check(at, entry, intent, detail as never);
    };
    expect(answers).toEqual([true, true]);
    expect(honest.reason).toBe('limit');
    expect(await check({})).toBe(true);
    // Nobody, somebody who resigned, twice the same, out of order and text.
    for (const winners of [[], [0], [0, 1], [1, 1], [2, 1], ['1']])
      expect(await check({ winners }), JSON.stringify(winners)).toBe(false);
    for (const score of [5, '5', [5]])
      expect(await check({ score }), JSON.stringify(score)).toBe(false);
    return;
  }
}, 60000);

test('a guest compares the certified move with the one it sealed', async () => {
  const game = await deal(3);
  await game.play(0, { type: 'draw' });
  await game.play(0, { type: 'pass' });
  const { intent, opening } = await game.sign(1, { type: 'draw' });
  // A second move for the same revision, as after a refusal. Both are signed.
  const second = await game.sign(1, { type: 'resign' });
  for (const own of [
    { intent, opening },
    { intent: second.intent, opening: second.opening },
  ])
    expect((await game.entry(own.intent, own.opening)).answers).toEqual([
      true,
      true,
    ]);
  // The dealer certifies the first seal with the second move's event.
  const swapped = await game.entry(second.intent, second.opening);
  const detail = game.ports[0]!.detail(swapped.decision.secret, 1);
  const reloaded = new Cards(game.tables[1]!);
  reloaded.view = game.view(1);
  for (const port of [game.ports[1]!, reloaded]) {
    expect(await port.check(game.at, swapped.body, intent, detail)).toBe(false);
    expect(await port.check(game.at, swapped.body, second.intent, detail)).toBe(
      true,
    );
  }
  const honest = await game.entry(intent, opening);
  await honest.commit();
  await game.play(1, { type: 'pass' });
  await game.play(2, { type: 'draw' });
});

test('the public table has to follow from the move', async () => {
  const game = await deal(3);
  const { intent, opening } = await game.sign(0, { type: 'draw' });
  const { decision, body } = await game.entry(intent, opening);
  const { view, event } = game.ports[0]!.detail(
    decision.secret,
    1,
  ) as unknown as {
    view: CardView;
    event: CardViewEvent;
  };
  const check = async (change: Partial<CardView['table']>) => {
    const table = { ...view.table, ...change };
    const forged = [
      { ...view, table },
      { ...event, table },
    ] as const;
    const { at } = game;
    const digest = await hash(sha, 'card-view', [
      at.start,
      at.revision,
      1,
      ...forged,
    ] as unknown as Json);
    const common = 'a'.repeat(64);
    const entry = { ...body, event: await certified(at, ...forged, common) };
    const detail = { view: forged[0], event: forged[1], digest, common };
    return game.ports[1]!.check(at, entry, intent, detail as never);
  };
  expect(await check({})).toBe(true);
  expect(await check({ status: ['playing', 'resigned', 'playing'] })).toBe(
    false,
  );
  expect(await check({ turn: 2 })).toBe(false);
  expect(await check({ sizes: [9, 7, 7] })).toBe(false);
});

test('the dealer refuses an opening without a canonical form', async () => {
  const game = await deal(2);
  const opening = {
    action: { type: 'play', card: 1.5 },
    salt: 'a'.repeat(64),
  };
  const intent = { seat: 1, payload: { sealed: start } } as unknown as Intent;
  expect(await game.ports[0]!.decide(game.at, intent, opening)).toBeNull();
});

test.each([3, 4, 5, 6])(
  'only the granted departure can change a %i-seat table',
  async (size) => {
    const game = await deal(size);
    const [dealer, guest] = game.ports as [Cards, Cards, ...Cards[]];
    const before = game.at;
    const lost = size - 1;
    const members = before.members.slice(0, -1);
    const initial = {
      number: 1,
      authority: 0,
      base: { revision: 0, hash: start },
      opening: start,
      grant: null,
      members: before.members,
    };
    const opened = { ...initial, number: 2, grant: start, members };
    const at = { ...before, epoch: 2, members, epochs: [initial, opened] };
    const unproven = { ...at, epochs: [initial, { ...opened, grant: null }] };
    expect(
      await dealer.submit(before, { type: 'remove-seat', seat: lost }),
    ).toBeNull();
    expect(await dealer.decide(unproven, null)).toBeNull();
    const decision = (await dealer.decide(at, null))!;
    const body = decision as unknown as Proposal;
    const detail = dealer.detail(decision.secret, 1) as {
      view: CardView;
      event: CardViewEvent;
      digest: string;
      common: string;
    };
    expect(await guest.check(before, body, null, detail)).toBe(false);
    expect(await guest.check(unproven, body, null, detail)).toBe(false);
    expect(await guest.check(at, body, { seat: 0 } as Intent, detail)).toBe(
      false,
    );
    for (const seat of members.slice(1)) {
      const own = dealer.detail(decision.secret, seat);
      expect(await game.ports[seat]!.check(at, body, null, own)).toBe(true);
      expect(own).toMatchObject({
        view: { hand: game.view(seat).hand },
        event: { drawn: [], recipient: null },
      });
    }
    const { view, event } = detail;
    const table = { ...view.table, turn: 1 };
    for (const change of [
      { table },
      { action: { type: 'remove-seat', seat: 1 } },
      { actor: 1 },
      { drawn: game.view(lost).hand },
    ]) {
      const forged = [
        { ...view, table: change.table ?? view.table },
        { ...event, ...change },
      ] as const;
      const digest = await hash(sha, 'card-view', [
        at.start,
        at.revision,
        1,
        ...forged,
      ]);
      const { common } = detail;
      const entry = { ...body, event: await certified(at, ...forged, common) };
      expect(
        await guest.check(at, entry, null, {
          view: forged[0],
          event: forged[1],
          digest,
          common,
        }),
      ).toBe(false);
    }
    const hand = game.view(lost).hand;
    await dealer.apply(at, body, null, decision.secret);
    const full = dealer['dealer']!.state as CardState;
    expect(full.hands[lost]).toEqual([]);
    expect(full.stock.slice(-hand.length)).toEqual(hand);
  },
);

test('a guest refuses a deal with a different stacking setting', async () => {
  const agreed = new Deal(2, 'yes');
  const other = new Deal(2, 'no');
  const honest = await agreed.entry();
  expect(honest.answers).toEqual([true]);
  const forged = await other.entry();
  expect(
    await agreed.ports[1]!.check(
      agreed.at,
      forged.body,
      null,
      other.ports[0]!.detail(forged.decision.secret, 1),
    ),
  ).toBe(false);
});

test('a guest refuses an immediate penalty when stacking was signed', async () => {
  const game = new Deal(3, 'yes');
  const guest = game.ports[1]!;
  const deck = Array.from({ length: 108 }, (_, id) => id);
  const first = [23, 1, 2, 3, 4, 5, 6];
  const hands = [
    first,
    [25, 26, 27, 28, 29, 30, 31],
    [50, 51, 52, 53, 54, 55, 56],
  ];
  const order = [
    ...first.flatMap((card, i) => [card, hands[1]![i]!, hands[2]![i]!]),
    0,
    ...deck.filter((card) => card !== 0 && !hands.flat().includes(card)),
  ];
  const players = ['seat-0', 'seat-1', 'seat-2'];
  const viewer = { kind: 'player', playerId: 'seat-1' } as const;
  const before = colorCards.create(
    { players, options: { stack: 'yes' } },
    order,
  );
  guest.view = colorCards.project(before, viewer);
  const at = { ...game.at, revision: 2 };
  const action = { type: 'play', card: 23 } as const;
  for (const stack of ['yes', 'no'] as const) {
    const state = { ...before, table: { ...before.table, options: { stack } } };
    const next = colorCards.decide(state, action, { actor: players[0]! }, null);
    if (!next.ok) throw new Error(next.code);
    // Keep the signed option on the public table while applying the wrong rule.
    const event = colorCards.projectEvent(
      {
        ...next.value,
        table: { ...next.value.table, options: { stack: 'yes' } },
      },
      viewer,
    );
    const view = colorCards.reduceView(guest.view, event, 0);
    const common = 'a'.repeat(64);
    const digest = await hash(sha, 'card-view', [
      at.start,
      at.revision,
      1,
      view,
      event,
    ]);
    const entry = {
      event: await certified(at, view, event, common),
      result: null,
    } as Proposal;
    expect(
      await guest.check(at, entry, { seat: 0 } as Intent, {
        view,
        event,
        digest,
        common,
      }),
    ).toBe(stack === 'yes');
  }
});
