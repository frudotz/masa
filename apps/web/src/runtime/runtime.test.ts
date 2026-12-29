import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { expect, test, vi } from 'vitest';
import { Storage } from '@masa/storage';
import { FakeClock, TestClock } from '../../../../packages/lobby/test/clock';
import {
  deck,
  lab,
  clients,
  until,
  bots,
  Browser,
  stable,
  begin,
  table,
  move,
  play,
  settled,
  moveTiles,
  pairs,
  spades,
} from './browser.test-helper';
import { Runtime } from './index';
import type { Snapshot, Action, Rules } from './index';
import { okey } from '@masa/game-okey';
import type { OkeyView } from '@masa/game-okey';
import type { Okey101View } from '@masa/game-okey-101';
import type { PistiView } from '@masa/game-pisti';
import { batak } from '@masa/game-batak';
import type { BatakState, BatakView } from '@masa/game-batak';
import { Authority } from '@masa/game-engine';
import type { Checkpoint } from '@masa/game-engine';
import { placeFleet, vessels } from '@masa/game-fleet';
import { sealAction } from '@masa/protocol';
import * as rules from './rules';
import { choose, random, sha } from './rules';

test('a mixed table restores the pending bot turn without contacting the room service', async () => {
  const storage = new Storage(new IDBFactory());
  const clock = new FakeClock();
  const fetch = vi.fn<typeof globalThis.fetch>();
  const options = { storage, clock, fetch, thinkMs: 350 };
  const human = new Runtime(options);
  await human.startLocal('checkers', [{ name: 'A' }, { name: 'B', bot: true }]);
  const action = human
    .getSnapshot()
    .legal.find((item) => item.type === 'move')!;
  expect(await human.act(action)).toBe('accepted');
  expect(human.getSnapshot().waiting).toContain('bot');
  human.close();
  const restored = new Runtime(options);
  clients.add(restored);
  expect(await restored.restoreLocal()).toBe(true);
  clock.advance(349);
  expect(restored.getSnapshot().revision).toBe(1);
  // Not busy: in the card game a player may catch somebody while the bot thinks.
  expect(restored.getSnapshot().waiting).toContain('bot');
  expect(restored.getSnapshot().legal.map(({ type }) => type)).not.toContain(
    'move',
  );
  clock.advance(1);
  const next = await until(
    restored,
    (s) => s.revision === 2 && !s.busy,
    'human turn',
  );
  expect(next.turn).toBe(0);
  expect(next.seat).toBe(0);
  expect(next.room).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});

test('hotseat cards close between hands and after reload', async () => {
  const storage = new Storage(new IDBFactory());
  const client = new Runtime({ storage });
  await client.startLocal('color-cards', [{ name: 'A' }, { name: 'B' }]);
  expect(client.getSnapshot().handoff).toBe(true);
  client.reveal();
  expect(await client.act({ type: 'draw' })).toBe('accepted');
  const before = client.getSnapshot();
  client.close();
  const restored = new Runtime({ storage });
  expect(await restored.restoreLocal()).toBe(true);
  expect(restored.getSnapshot().handoff).toBe(true);
  restored.reveal();
  expect(
    JSON.stringify(restored.getSnapshot().view) === JSON.stringify(before.view),
  ).toBe(true);
  expect(await restored.act({ type: 'pass' })).toBe('accepted');
  expect(restored.getSnapshot().view).toMatchObject({ hand: [] });
  expect(restored.getSnapshot().handoff).toBe(true);
  await restored.leave();
  expect(await restored.restoreLocal()).toBe(false);
});

test('Okey on one device covers the tiles at every change, and a person deals', async () => {
  const storage = new Storage(new IDBFactory());
  const client = new Runtime({ storage, thinkMs: 0 });
  clients.add(client);
  await expect(client.startLocal('okey', bots(3))).rejects.toThrow();
  const people = [
    { name: 'A' },
    { name: 'B', bot: true },
    { name: 'C' },
    { name: 'D', bot: true },
  ];
  await client.startLocal('okey', people);
  const asked = (s: Snapshot) =>
    !!s.result || s.handoff || (!s.busy && s.legal.length > 1);
  let covers = 0;
  let hands = 0;
  for (;;) {
    const s = await until(client, asked, 'a person');
    if (s.result) break;
    if (s.handoff) {
      covers++;
      expect(s.view).toMatchObject({ seat: null, hand: [] });
      expect(s.legal).toEqual([]);
      client.reveal();
      expect(client.getSnapshot().seat).toBe(s.turn);
      continue;
    }
    expect([0, 2]).toContain(s.seat);
    const action = choose(s.view!, s.seat!)!;
    if (action.type === 'deal') {
      hands++;
      expect(s.seat).toBe(0);
    }
    expect(await client.act(action)).toBe('accepted');
  }
  expect(hands).toBeGreaterThan(0);
  expect(covers).toBeGreaterThan(2 * hands);
}, 30000);

test('101 on one device covers the rack after every turn and every deal', async () => {
  const client = new Runtime({ storage: new Storage(new IDBFactory()) });
  clients.add(client);
  const people = ['A', 'B', 'C', 'D'].map((name) => ({ name }));
  await client.startLocal('okey-101', people);
  let last = -1;
  for (let i = 0; i < 90; i++) {
    const covered = client.getSnapshot();
    if (covered.handoff) {
      expect(covered.view).toMatchObject({ seat: null, hand: [] });
      for (const event of covered.events)
        expect(event).toMatchObject({ hand: null });
      client.reveal();
    }
    const { view, seat, turn } = client.getSnapshot();
    const action = choose(view!, seat!)!;
    if (action.type === 'deal') {
      // Everybody looks at the points together. The new racks are covered again, whoever begins.
      expect(covered.handoff).toBe(false);
      last = -1;
    } else {
      expect(covered.handoff).toBe(turn !== last);
      expect(seat).toBe(turn);
      last = turn!;
    }
    expect(await client.act(action)).toBe('accepted');
  }
}, 30000);

test('Pişti seats two, or two pairs who win together', async () => {
  const client = new Runtime({
    storage: new Storage(new IDBFactory()),
    thinkMs: 0,
  });
  clients.add(client);
  await expect(client.startLocal('pisti', bots(3))).rejects.toThrow();
  await client.startLocal('pisti', bots(4));
  const end = await until(client, (s) => !!s.result, 'bots finish');
  const { winners } = end.result!;
  // Now and then both pairs end level. Then they share it, and nobody's wins go up.
  const isShared = winners.length === 4;
  if (!isShared) {
    expect(winners).toHaveLength(2);
    expect(winners[1]! - winners[0]!).toBe(2);
  }
  expect(end.wins).toEqual(
    [0, 1, 2, 3].map((seat) => Number(!isShared && winners.includes(seat))),
  );
}, 30000);

test('Pişti on one device covers the cards after every one', async () => {
  const client = new Runtime({ storage: new Storage(new IDBFactory()) });
  clients.add(client);
  await client.startLocal('pisti', [{ name: 'A' }, { name: 'B' }]);
  for (let i = 0; i < 30; i++) {
    const covered = client.getSnapshot();
    expect(covered.handoff).toBe(true);
    expect(covered.view).toMatchObject({ seat: null, hand: [], known: [] });
    for (const event of covered.events)
      expect(event).toMatchObject({ captured: [], revealed: [] });
    client.reveal();
    const { view, seat, turn } = client.getSnapshot();
    expect(seat).toBe(turn);
    expect(await client.act(choose(view!, seat!)!)).toBe('accepted');
  }
}, 30000);

test('a win may be laid out in another way than the solver found', async () => {
  const table = okey.create({ players: ['a', 'b', 'c', 'd'] }, deck).table;
  // Three red, blue and black runs of 1 to 3 are three groups as well, and twice 1 to 3 in yellow.
  const runs = [
    [0, 1, 2],
    [26, 27, 28],
    [39, 40, 41],
    [13, 14, 15, 16, 17],
  ];
  const groups = [
    [0, 26, 39],
    [1, 27, 40],
    [2, 28, 41],
    [13, 14, 15, 16, 17],
  ];
  const tile = 60;
  const hand = [...runs.flat(), tile].sort((a, b) => a - b);
  const view: OkeyView = {
    kind: 'view',
    seat: 0,
    hand,
    table: { ...table, indicator: 24 },
  };
  for (const sets of [runs, groups])
    expect(rules.variant(view, 0, { type: 'finish', tile, sets })).toBe(true);
  expect(
    rules.variant(view, 0, { type: 'finish', tile, sets: [runs.flat()] }),
  ).toBe(false);
});

test('local results and tallies follow the seats shown after a rematch', async () => {
  const client = new Runtime({ storage: new Storage(new IDBFactory()) });
  clients.add(client);
  await client.startLocal('checkers', [{ name: 'A' }, { name: 'B' }]);
  expect(await client.act({ type: 'resign' })).toBe('accepted');
  expect(await client.rematch()).toBeNull();
  expect(await client.act({ type: 'resign' })).toBe('accepted');
  const { names, result, wins } = client.getSnapshot();
  expect(names).toEqual(['B', 'A']);
  expect(result?.winners).toEqual([1]);
  expect(wins).toEqual([1, 1]);
});

test('Okey with two people and two bots survives reloads and starts again', async () => {
  const players = await table('okey');
  const [host, guest] = players as [Browser, Browser];
  expect(host.now.names).toEqual(['A', 'Masa Bot 1', 'P2', 'Masa Bot 2']);
  for (let i = 0; i < 5; i++) await moveTiles(players);
  for (const p of players) {
    const before = p.now;
    await p.reload();
    for (const other of players)
      await other.until(
        (s) => stable(s) && s.revision === before.revision,
        'resume',
      );
    expect(p.now.view).toEqual(before.view);
  }
  await moveTiles(players);
  expect(await guest.client.act({ type: 'resign' })).toBe('accepted');
  await Promise.all(players.map((p) => p.until((s) => !!s.result, 'end')));
  expect(host.now.result!.winners).not.toContain(guest.now.seat);
  expect(await host.client.rematch()).toBeNull();
  await begin(players, 'okey');
  await settled(players);
  // The first of the two bots begins this time.
  expect((host.now.view as OkeyView).table.first).toBe(1);
}, 60000);

test('101 with two people and two bots survives reloads and starts again', async () => {
  const players = await table('okey-101');
  const [host, guest] = players as [Browser, Browser];
  expect(host.now.names).toEqual(['A', 'Masa Bot 1', 'P2', 'Masa Bot 2']);
  // Long enough for sets on the table and an okey that somebody may have taken from them.
  for (let i = 0; i < 24; i++) {
    // A seat sends at most 120 messages a minute, and only the test moves the clock.
    if (i % 12 === 11) {
      await lab.advance(61000);
      for (const p of players) p.clock.skip(61000);
    }
    await moveTiles(players);
  }
  for (const p of players) {
    const before = p.now;
    await p.reload();
    for (const other of players)
      await other.until(
        (s) => stable(s) && s.revision === before.revision,
        'resume',
      );
    expect(p.now.view).toEqual(before.view);
  }
  await moveTiles(players);
  expect(await guest.client.act({ type: 'resign' })).toBe('accepted');
  await Promise.all(players.map((p) => p.until((s) => !!s.result, 'end')));
  expect(host.now.result!.winners).not.toContain(guest.now.seat);
  expect(await host.client.rematch()).toBeNull();
  await begin(players, 'okey-101');
  await settled(players);
  expect((host.now.view as Okey101View).table.first).toBe(1);
}, 60000);

test.each([2, 3])(
  '101 with partners, %i people: a reload and a rematch keep the rules',
  async (people) => {
    const options = { form: 'pairs', hands: 3, rising: 'yes' };
    const players = await table('okey-101', people, options);
    const [host, guest] = players as [Browser, Browser];
    // Two people sit opposite each other. Of three, the second sits next to the host.
    expect(host.now.names).toEqual(
      people === 2
        ? ['A', 'Masa Bot 1', 'P2', 'Masa Bot 2']
        : ['A', 'P2', 'P3', 'Masa Bot 1'],
    );
    for (let i = 0; i < 6; i++) await moveTiles(players);
    const before = guest.now;
    await guest.reload();
    for (const other of players)
      await other.until(
        (s) => stable(s) && s.revision === before.revision,
        'resume',
      );
    expect(guest.now.view).toEqual(before.view);
    expect(guest.now.rules).toEqual(options);
    await moveTiles(players);
    expect(await guest.client.act({ type: 'resign' })).toBe('accepted');
    await Promise.all(players.map((p) => p.until((s) => !!s.result, 'end')));
    const me = guest.now.seat!;
    const other = [(me + 1) % 4, (me + 3) % 4].sort((a, b) => a - b);
    expect([...host.now.result!.winners].sort()).toEqual(other);
    expect(host.now.wins).toEqual(
      [0, 1, 2, 3].map((seat) => Number(other.includes(seat))),
    );
    expect(await host.client.rematch()).toBeNull();
    await begin(players, 'okey-101');
    await settled(players);
    for (const p of players)
      expect((p.now.view as Okey101View).table).toMatchObject({
        options,
        first: 1,
      });
  },
  60000,
);

test('Pişti with three people and a bot survives reloads and starts again', async () => {
  const players = await table('pisti', 3);
  const [host, guest] = players as [Browser, Browser];
  expect(host.now.names).toEqual(['A', 'P2', 'P3', 'Masa Bot 1']);
  for (let i = 0; i < 6; i++) await moveTiles(players);
  for (const p of players) {
    const before = p.now;
    await p.reload();
    for (const other of players)
      await other.until(
        (s) => stable(s) && s.revision === before.revision,
        'resume',
      );
    expect(p.now.view).toEqual(before.view);
  }
  await moveTiles(players);
  expect(await guest.client.act({ type: 'resign' })).toBe('accepted');
  await Promise.all(players.map((p) => p.until((s) => !!s.result, 'end')));
  expect(host.now.result!.winners).toEqual([0, 2]);
  expect(host.now.wins).toEqual([1, 0, 1, 0]);
  expect(await host.client.rematch()).toBeNull();
  await begin(players, 'pisti');
  await settled(players);
  expect((host.now.view as PistiView).table.first).toBe(1);
}, 60000);

test.each(['okey', 'okey-101', 'pisti', 'batak'] as const)(
  '%s does not go on with three, and ends without a result',
  async (game) => {
    const players = await table(game, 3);
    const [host, guest, lost] = players as [Browser, Browser, Browser];
    await moveTiles(players);
    await lost.client.leave();
    for (const p of [host, guest]) {
      await p.until((s) => s.room?.matchStatus === 'paused', 'paused');
      expect(p.client.continueWithoutSeat()).toBe(false);
    }
    const before = host.now.revision;
    await lab.advance(125000);
    for (const p of [host, guest]) p.clock.skip(125000);
    for (const p of [host, guest]) {
      const end = await p.until((s) => !!s.room?.match?.ended, 'ended');
      expect(end.revision).toBe(before);
      expect(end.result).toBeNull();
    }
  },
  60000,
);

test('Batak in pairs: partners win together, and a rematch and a reload keep the rules', async () => {
  const five = { form: 'pairs', hands: 5 };
  const players = await table('batak', 2, five);
  const [host, guest] = players as [Browser, Browser];
  // The two people sit opposite each other, so they are partners.
  expect(host.now.names).toEqual(['A', 'Masa Bot 1', 'P2', 'Masa Bot 2']);
  for (let i = 0; i < 8; i++) await moveTiles(players);
  for (const p of players) {
    const before = p.now;
    await p.reload();
    for (const other of players)
      await other.until(
        (s) => stable(s) && s.revision === before.revision,
        'resume',
      );
    expect(p.now.view).toEqual(before.view);
    expect(p.now.rules).toEqual(five);
  }
  for (let count = 0; !host.now.result; count++) {
    if (count % 12 === 11) {
      await lab.advance(61000);
      for (const p of players) p.clock.skip(61000);
    }
    await moveTiles(players);
  }
  const { winners } = host.now.result!;
  expect((host.now.view as BatakView).table.hand).toBe(5);
  if (winners.length === 2)
    expect(guest.now.wins).toEqual(
      [0, 1, 2, 3].map((seat) => Number(winners.includes(seat))),
    );
  expect(await host.client.rematch()).toBeNull();
  await begin(players, 'batak');
  await settled(players);
  for (const p of players) {
    expect(p.now.rules).toEqual(five);
    expect((p.now.view as BatakView).table).toMatchObject({
      options: five,
      first: 1,
    });
  }
}, 60000);

/** Host and guest in a lobby of Batak, before anybody is ready. */
async function lobby(options?: Rules) {
  const [host, guest] = [new Browser(), new Browser()];
  const { secret } = await host.client.createRoom('batak', 'A', options);
  const roomId = host.now.room!.room!;
  await guest.client.joinByInvite({ roomId, secret, playerName: 'B' });
  await guest.until((s) => s.game === 'batak', 'join');
  return { host, guest };
}
const isReady = (s: Snapshot) =>
  s.room?.seats.length === 2 && s.room.seats.every(({ ready }) => ready);

test('a guest sees the rules before saying ready, and other rules withdraw it', async () => {
  const { host, guest } = await lobby(pairs);
  expect(guest.now.rules).toEqual(pairs);
  guest.client.setReady();
  await host.until(isReady, 'ready');
  // The same rules again change nothing.
  expect(host.client.changeRules({ ...pairs })).toBeNull();
  expect(isReady(host.now)).toBe(true);
  expect(host.client.changeRules(spades)).toBeNull();
  expect(isReady(host.now)).toBe(false);
  expect(host.client.startMatch()).toBe('not-ready');
  await guest.until((s) => s.rules?.['form'] === 'spades', 'new rules');
  expect(isReady(guest.now)).toBe(false);
  expect(() => host.client.changeRules({ form: 'spades' })).toThrow();
  expect(guest.client.changeRules(pairs)).toBe('not-owner');
  await begin([host, guest], 'batak');
  expect((guest.now.view as BatakView).table.options).toEqual(spades);
  expect(host.client.changeRules(pairs)).toBe('match-running');
}, 30000);

test('a host that shows one rule and starts another gets no signature', async () => {
  const { host, guest } = await lobby(pairs);
  guest.client.setReady();
  await host.until(isReady, 'ready');
  // A modified host page: the guest was told nothing about these terms.
  const session = host.client['session']!;
  session['table'] = {
    game: 'batak',
    terms: rules.terms('batak', 0, { form: 'spades', hands: 11 }),
  };
  const votes = vi.spyOn(guest.client['session']! as never, 'vote' as never);
  expect(session.startMatch()).toBeNull();
  await vi.waitFor(() => expect(votes).toHaveBeenCalled());
  await votes.mock.results[0]!.value;
  expect(guest.now.view).toBeNull();
  expect(guest.now.room!.match).toBeNull();
  expect(host.now.room!.match).toBeNull();
  expect(guest.now.rules).toEqual(pairs);
}, 30000);

test('settings must be the plain object that was signed', () => {
  const settings = { first: 0, options: { ...pairs } };
  expect(rules.readSettings('batak', settings)).toEqual(settings);
  const inherited = Object.assign(Object.create(settings) as object, {
    'first,options': 1,
  });
  for (const bad of [
    inherited,
    { ...settings, [Symbol('x')]: 1 },
    Object.assign(Object.create({ first: 0 }) as object, {
      options: pairs,
      x: 1,
    }),
  ])
    expect(rules.readSettings('batak', bad)).toBeNull();
});

test('the first view has the signed rules', () => {
  const tries = { tries: 1, hit: 'again', block: 'no' };
  expect(rules.initial('race-board', [0, 1], 0, tries)).toMatchObject({
    options: tries,
  });
  expect(rules.initial('fleet', [0, 1], 0, { hit: 'again' })).toMatchObject({
    options: { hit: 'again' },
  });
});

test('nobody can be ready for rules that this page does not know', async () => {
  const { host, guest } = await lobby();
  host.client['session']!.setGame({
    ...rules.terms('batak'),
    settings: { first: 0, options: { form: 'gömmeli', hands: 11 } },
  });
  await guest.until((s) => s.rules === null, 'unknown rules');
  guest.client.setReady();
  expect(guest.client['session']!['accepted']).toBeNull();
}, 30000);

test('a local match keeps its rules, and one saved without any goes on with the defaults', async () => {
  const storage = new Storage(new IDBFactory());
  const people = [{ name: 'A' }, ...bots(3)];
  const client = new Runtime({ storage, thinkMs: 1e6 });
  clients.add(client);
  await expect(
    client.startLocal('batak', people, { form: 'pairs' }),
  ).rejects.toThrow('Unknown rules');
  await client.startLocal('batak', people, pairs);
  expect(client.getSnapshot().rules).toEqual(pairs);
  await client.act({ type: 'resign' });
  // The other pair has won, and both of them count it.
  expect(client.getSnapshot().wins).toEqual([0, 1, 0, 1]);
  await client.rematch();
  expect(client.getSnapshot().rules).toEqual(pairs);
  const again = new Runtime({ storage, thinkMs: 1e6 });
  clients.add(again);
  expect(await again.restoreLocal()).toBe(true);
  expect(again.getSnapshot().rules).toEqual(pairs);
  await again.changeGame('color-cards');
  expect(again.getSnapshot().rules).toEqual({ stack: 'no' });

  // As it lay on the disk before there were options: neither the record nor the table has any.
  await client.startLocal('batak', people);
  type Saved = { options?: unknown; save: Checkpoint<BatakState> };
  const saved = (await storage.update<Saved>('local'))!;
  const { state } = saved.save;
  const table = { ...state.table };
  delete (table as { options?: unknown }).options;
  const seats = ['seat-0', 'seat-1', 'seat-2', 'seat-3'];
  const old = await Authority.create(
    { ...batak, create: () => ({ ...state, table }) },
    sha,
    {
      matchId: 'old',
      players: seats,
      epoch: 1,
      at: 0,
      config: { players: seats, first: 0 },
      facts: [],
    },
  );
  const save = await old.checkpoint();
  await storage.update('local', () => {
    const record: Partial<Saved> = { ...saved, save };
    delete record.options;
    return record;
  });
  const before = new Runtime({ storage, thinkMs: 0 });
  clients.add(before);
  expect(await before.restoreLocal()).toBe(true);
  const now = before.getSnapshot();
  expect(now.rules).toEqual({ form: 'auction', hands: 11 });
  expect((now.view as BatakView).table.options).toBeUndefined();
  expect(await before.act({ type: 'pass' })).toBe('accepted');
  await until(before, (s) => s.revision > 2, 'the bots go on');
}, 30000);

test('a Tavla pair and a turn in its own order survive a reload', async () => {
  const players = await table('backgammon');
  const [host, guest] = players as [Browser, Browser];
  const playing = () => {
    const { view } = host.now;
    if (!view || !('bar' in view)) throw new Error('Missing Tavla');
    return view;
  };
  while (!playing().rolled || playing().rolled![0] === playing().rolled![1]) {
    if (host.now.revision > 12) return; // Doubles all along: nothing to turn round.
    await move(players);
  }
  const before = playing();
  for (const p of players) {
    await p.reload();
    for (const other of players) await other.until((s) => stable(s), 'resume');
    expect(p.now.view).toEqual(before);
  }
  // Two men that move apart may go in either order; only one order is listed.
  const actor = players.find((p) => p.now.seat === p.now.turn)!;
  const turned = actor.now.legal.flatMap((action) =>
    action.type === 'move' && 'steps' in action && action.steps.length === 2
      ? [{ ...action, steps: [action.steps[1]!, action.steps[0]!] }]
      : [],
  );
  const choice = turned.find((action) =>
    rules.variant(actor.now.view!, actor.now.seat!, action),
  )!;
  await move(players, choice);
  for (const p of [host, guest])
    expect(p.now.events[0]).toMatchObject({ action: choice });
}, 60000);

test('two seats reload, rematch, rotate while keeping the dealer, and switch games', async () => {
  const players = await table('color-cards');
  const [host, guest] = players as [Browser, Browser];
  await move(players);
  for (const p of players) {
    const before = p.now;
    await p.reload();
    for (const other of players)
      await other.until(
        (s) => stable(s) && s.revision === before.revision,
        'resume',
      );
    expect(p.now.seat).toBe(before.seat);
    expect(JSON.stringify(p.now.view) === JSON.stringify(before.view)).toBe(
      true,
    );
  }
  await play(players);
  const wins = host.now.wins;
  expect(host.now.suggestNewRoom).toBe(true);
  expect(await host.client.rematch()).toBeNull();
  await begin(players, 'color-cards');
  expect(host.now.seat).toBe(0);
  expect(guest.now.turn).toBe(1);
  expect(guest.now.wins).toEqual(wins);
  await move(players, { type: 'resign' });
  expect(await host.client.changeGame('checkers')).toBeNull();
  await begin(players, 'checkers');
  await play(players);
});

test('a guest calls a missed card while another seat is on turn', async () => {
  const players = await table('color-cards', 3);
  const catcher = () =>
    players.find(
      (p) =>
        p.now.turn !== p.now.seat &&
        p.now.legal.some(({ type }) => type === 'catch'),
    );
  // Nobody announces: the first hand that shrinks to one card can be caught.
  for (let i = 0; i < 300 && !catcher(); i++) {
    if (players[0]!.now.result) {
      expect(await players[0]!.client.rematch()).toBeNull();
      await begin(players, 'color-cards');
    }
    if (i % 12 === 11) {
      await lab.advance(61000);
      for (const p of players) p.clock.skip(61000);
    }
    const actor = players.find((p) => p.now.seat === p.now.turn)!;
    const play = actor.now.legal.find((action) => action.type === 'play');
    await move(
      players,
      play?.type === 'play'
        ? { ...play, announce: false }
        : actor.now.legal[0]!,
    );
  }
  const caller = catcher()!;
  expect(caller).toBeDefined();
  const before = caller.now.revision;
  expect(await caller.client.act({ type: 'catch' })).toBe('accepted');
  await Promise.all(
    players.map((p) =>
      p.until((s) => s.revision > before && stable(s), 'catch'),
    ),
  );
  for (const p of players) {
    expect(p.now.revision).toBe(before + 1);
    expect(p.now.legal.map(({ type }) => type)).not.toContain('catch');
  }
}, 120000);

test('only a granted departure removes a race player and changes the host', async () => {
  const players = await table('race-board', 3);
  const [host, heir, other] = players as [Browser, Browser, Browser];
  const revision = host.now.revision;
  expect(await host.client.act({ type: 'remove-seat', seat: 1 })).toBe(
    'illegal-action',
  );
  await host.client['session']!.act({
    type: 'remove-seat',
    seat: 1,
    removed: 1,
  });
  expect(host.now.revision).toBe(revision);
  expect(host.now.room?.match?.refusals).toBe(1);
  host.client.close();
  await heir.until((s) => s.room?.matchStatus === 'paused', 'paused');
  heir.clock.skip(8000);
  await other.until((s) => !!s.room?.match?.removal, 'removal');
  await vi.waitFor(() =>
    expect(heir.client['session']?.['view']?.match.away.length).toBe(1),
  );
  expect(heir.client.continueWithoutSeat()).toBe(false);
  await lab.advance(31000);
  other.net.cut();
  other.clock.skip(1000);
  await heir.until((s) => !!s.room?.match?.removal?.possible, 'choice');
  expect(heir.client.continueWithoutSeat()).toBe(true);
  await other.until((s) => !!s.room?.match?.removal?.asked, 'consent');
  expect(other.client.continueWithoutSeat()).toBe(true);
  for (const p of [heir, other])
    await p.until(
      (s) =>
        stable(s) &&
        s.view !== null &&
        'pawns' in s.view &&
        s.view.status[0] === 'removed',
      'certified removal',
    );
  await move([heir, other]);
  await play([heir, other]);
}, 60000);

test.each([
  [3, 0],
  [2, 1],
])('card table of %i ends when seat %i leaves', async (size, seat) => {
  const players = await table('color-cards', size);
  const lost = players[seat]!;
  const { names } = lost.now;
  await lost.client.leave();
  for (const p of players.filter((p) => p !== lost)) {
    await p.until((s) => !!s.room?.match?.ended, 'left');
    expect(p.now.names).toEqual(names);
    expect(p.now.room?.match?.removal).toBeNull();
    expect(p.now.result).toBeNull();
  }
});

async function dropGuest(players: Browser[], lost: Browser) {
  const [host] = players as [Browser];
  const seat = lost.now.seat!;
  const rest = players.filter((p) => p !== lost);
  const revision = host.now.revision;
  const frames = watchPublic(host);
  const view = lost.now.view!;
  if (!('hand' in view)) throw new Error('Missing cards');
  await lab.counts();
  const sent = rest.map((p) => p.net.state.frames.length);
  lost.client.close();
  await host.until((s) => s.room?.matchStatus === 'paused', 'pause');
  host.clock.skip(8000);
  for (const p of rest)
    await p.until((s) => s.room?.match?.removal?.seat === seat, 'guest absent');
  expect(host.client.continueWithoutSeat()).toBe(false);
  await lab.advance(31000);
  for (const p of rest) p.clock.skip(31000);
  for (const p of rest) {
    await p.until((s) => !!s.room?.match?.removal?.possible, 'may agree');
    expect(p.client.continueWithoutSeat()).toBe(true);
  }
  for (const p of rest) {
    await p.until(
      (s) =>
        stable(s) &&
        s.revision === revision + 1 &&
        !!s.view &&
        'hand' in s.view &&
        s.view.table.status[seat] === 'removed',
      'guest removed',
    );
    expect(p.client['session']!.match!.hub).toBe(0);
  }
  if (process.env['MEASURE'])
    console.log(
      'P-06b',
      players.length,
      await lab.counts(),
      rest.reduce((n, p, i) => n + p.net.state.frames.length - sent[i]!, 0),
    );
  expect(
    frames.some((f) => /"(stock|hands|salt|deliveries|deal)":/.test(f)),
  ).toBe(false);
  if (view.hand.length > 1) {
    const hand = JSON.stringify(view.hand);
    expect(frames.some((f) => f.includes(hand))).toBe(false);
    for (const p of rest.slice(1))
      expect(JSON.stringify(await stored(p)).includes(hand)).toBe(false);
  }
  return rest;
}

test.each(['own turn', 'off turn', 'draw decision', 'catchable'])(
  'card guest lost during %s',
  async (situation) => {
    // Seat 1 gets six red numbers and the initial top is red.
    const deck = Array.from({ length: 108 }, (_, i) => i);
    for (let i = 0; i < 6; i++) {
      const slot = 4 * i + 1;
      const index = deck.indexOf(i + 1);
      [deck[slot], deck[index]] = [deck[index]!, deck[slot]!];
    }
    [deck[28], deck[0]] = [deck[0]!, deck[28]!];
    const shuffle = vi.spyOn(rules, 'shuffle').mockReturnValueOnce(deck);
    const players = await table('color-cards', 4);
    shuffle.mockRestore();
    const [host, lost, guest] = players as [Browser, Browser, Browser, Browser];
    if (situation !== 'off turn') {
      await move(players, { type: 'draw' });
      await move(players, { type: 'pass' });
    }
    if (situation === 'draw decision') await move(players, { type: 'draw' });
    if (situation === 'catchable') {
      for (let card = 1; card <= 6; card++) {
        await move(players, { type: 'play', card });
        if (card === 6) break;
        await lab.advance(61000);
        for (const p of players) p.clock.skip(61000);
        for (let i = 0; i < 3; i++) {
          await move(players, { type: 'draw' });
          await move(players, { type: 'pass' });
        }
      }
      expect(host.now.view).toMatchObject({ table: { catchable: 1 } });
    }
    const rest = await dropGuest(players, lost);
    expect(host.now.view).toMatchObject({
      table: {
        sizes: expect.arrayContaining([0]),
        turn: situation === 'off turn' ? 0 : 2,
        afterDraw: false,
        catchable: null,
      },
    });
    if (situation === 'own turn') {
      const before = guest.now.view;
      await guest.reload();
      await guest.until(stable, 'guest restored');
      expect(guest.now.view).toEqual(before);
      await lost.reload();
      await lost.until(
        (s) => !!s.room?.match?.watching,
        'removed guest watches',
      );
      expect(lost.now.view).toMatchObject({ seat: null, hand: [] });
      expect(lost.now.events).toEqual([]);
      expect(lost.now.legal).toEqual([]);
    }
    await move(rest, { type: 'draw' });
    if (situation === 'off turn') {
      const last = await dropGuest(rest, guest);
      expect(host.now.view).toMatchObject({
        table: {
          turn: 0,
          afterDraw: true,
          status: ['playing', 'removed', 'removed', 'playing'],
        },
      });
      await host.reload();
      await host.until(stable, 'dealer restored');
      await move(last, { type: 'pass' });
    }
  },
  60000,
);

/** Both others may agree now that seat 1 of three is away. */
async function mayAgree(rest: Browser[]) {
  const [host] = rest as [Browser];
  await host.until((s) => s.room?.matchStatus === 'paused', 'pause');
  host.clock.skip(8000);
  for (const p of rest)
    await p.until((s) => s.room?.match?.removal?.seat === 1, 'absent');
  await lab.advance(31000);
  for (const p of rest) p.clock.skip(31000);
  for (const p of rest)
    await p.until((s) => !!s.room?.match?.removal?.possible, 'may agree');
}

test('a guest whose page gave up while offline still learns that it was removed', async () => {
  const [host, lost, other] = (await table('color-cards', 3)) as [
    Browser,
    Browser,
    Browser,
  ];
  lost.net.state.down = true;
  lost.net.cut();
  await mayAgree([host, other]);
  for (const p of [host, other])
    expect(p.client.continueWithoutSeat()).toBe(true);
  for (const p of [host, other])
    await p.until((s) => stable(s) && s.revision === 2, 'guest removed');
  await lost.until((s) => s.room?.matchStatus === 'paused', 'offline');
  lost.clock.skip(121000);
  lost.clock.skip(6000);
  await lost.until((s) => !!s.room?.match?.ended, 'own limit');
  expect(lost.now.room?.match?.watching).toBe(false);
  lost.net.state.down = false;
  lost.client.retryConnection();
  await lost.until((s) => !!s.room?.match?.watching, 'removed');
  expect(lost.now.view).toMatchObject({ seat: null, hand: [] });
  // Also after the end of the match, here because the dealer goes.
  await host.client.leave();
  await other.until((s) => s.room?.match?.ended === 'left', 'dealer left');
  expect(lost.now.room?.match?.watching).toBe(true);
});

test('a guest is not asked about its own removal, and the others know its name', async () => {
  const players = await table('color-cards', 3);
  const [host, lost, other] = players as [Browser, Browser, Browser];
  const { names } = host.now;
  lost.client.close();
  await mayAgree([host, other]);
  // The way back is closed, but one consent does not arrive.
  other.client['session']!['client']!.sendWire = () => false;
  for (const p of [host, other])
    expect(p.client.continueWithoutSeat()).toBe(true);
  await vi.waitFor(() =>
    expect(host.client['session']?.['view']?.match.removal?.seat).toBe(1),
  );
  await lost.reload();
  await lost.until((s) => s.room?.waitingForSeat === 1, 'being removed');
  await vi.waitFor(() =>
    expect(lost.client['session']!.match!.state.removable).toBe(1),
  );
  expect(lost.now.room?.match?.removal).toBeNull();
  expect(lost.client.continueWithoutSeat()).toBe(false);
  await lost.client.leave();
  await host.until((s) => s.room?.seats.length === 2, 'seat left');
  expect(host.now.names).toEqual(names);
});

test('restart after the draft with the die, before sending the opening', async () => {
  const [host, guest] = (await table('race-board')) as [Browser, Browser];
  const match = host.client['session']!.match!;
  const { store, peers } = match['options'];
  const save = store.save.bind(store);
  const sent = vi.spyOn(peers, 'send');
  let die = 0;
  let delivered = 0;
  let crash!: () => void;
  const crashed = new Promise<void>((resolve) => {
    crash = resolve;
  });
  store.save = async (start, version, change) => {
    const saved = await save(start, version, change);
    const draft = change.secret?.value as
      { die: number; public: { s?: string } } | undefined;
    if (saved && draft?.public.s) {
      die = draft.die;
      delivered = sent.mock.calls.length;
      host.client.close();
      crash();
      throw new Error('Page gone before signing');
    }
    return saved;
  };
  expect(await host.client.act({ type: 'roll' })).toBe('accepted');
  await crashed;
  expect(die >= 1 && die <= 6).toBe(true);
  const disk = await store.load(match.start, 0);
  expect(disk?.record.localVote?.authorityDraft).toBe(true);
  expect(disk?.record.head.revision).toBe(1);
  expect(sent.mock.calls.length).toBe(delivered);
  expect(guest.now.revision).toBeLessThan(2);
  await host.reload();
  for (const p of [host, guest]) {
    await p.until((s) => stable(s) && s.revision === 2, 'same roll');
    expect(p.now.events[0]).toMatchObject({ rolled: die });
  }
});

async function stored(p: Browser) {
  const match = p.client['session']!.match!;
  return (await match['options'].store.load(match.start, 0))!;
}
function watchPublic(p: Browser) {
  const frames: string[] = [];
  const transport = p.client['session']!['transport']!;
  const send = transport['sendFrame'].bind(transport);
  transport['sendFrame'] = async (to, packets) => {
    for (const [, packet] of packets)
      frames.push(new TextDecoder().decode(packet));
    return send(to, packets);
  };
  return frames;
}

test('fleet stays on its owner through reload. A false miss and resignation award the rival', async () => {
  const players = await table('fleet');
  const [, guest] = players as [Browser, Browser];

  const outgoing = players.map(watchPublic);
  for (const p of players) {
    const match = p.client['session']!.match!;
    const { port } = match['options'];
    const sign = port.sign.bind(port);
    let storedBeforeSigning = false;
    port.sign = async (bytes) => {
      const body = JSON.parse(new TextDecoder().decode(bytes))[2];
      if (body.kind === 'ACTION' && body.payload.type === 'commit')
        storedBeforeSigning = !!(await new Storage(p.factory).update(
          'fleet:' + match.start,
        ));
      return sign(bytes);
    };
    await move(players);
    expect(storedBeforeSigning).toBe(true);
  }
  for (const [i, p] of players.entries()) {
    const rival = players[1 - i]!;
    const view = p.now.view!;
    if (!('shots' in view) || !view.own) throw new Error('Missing fleet');
    const disk = await stored(rival);

    for (const value of [
      JSON.stringify(disk),
      JSON.stringify(rival.now),
      ...outgoing.flat(),
    ])
      expect(value.includes(view.own.salt)).toBe(false);
    expect(
      await new Storage(rival.factory).update('fleet:' + disk.start),
    ).not.toBeUndefined();
    expect(
      JSON.stringify(disk).includes('"secrets":[') &&
        disk.secrets.every(
          (s) =>
            JSON.stringify(s.value) === '{}' ||
            JSON.stringify(s.value).includes('"public":{}'),
        ),
    ).toBe(true);
  }
  const view = guest.now.view!;
  if (!('shots' in view) || !view.own) throw new Error('Missing secret');
  const original = view.own;
  await guest.reload();
  await guest.until((s) => stable(s) && s.revision === 2, 'own fleet restored');
  expect(
    'shots' in guest.now.view! && guest.now.view.own?.salt === original.salt,
  ).toBe(true);
  // A modified guest discards its own layout to bypass its local truth check.
  await new Storage(guest.factory).update(
    'fleet:' + guest.now.room!.match!.start,
    () => undefined,
  );
  await guest.reload();
  for (const p of players)
    await p.until((s) => stable(s) && s.revision === 2, 'restored');
  await move(players, { type: 'fire', cell: original.layout[0]!.at });
  expect(guest.now.waiting).toContain('lost-layout');
  const dishonest = async (payload: Action) => {
    const revision = guest.now.revision;
    expect(await guest.client['session']!.act(payload)).toBe(true);
    for (const p of players)
      await p.until((s) => s.revision > revision && stable(s), 'signed claim');
  };
  await dishonest({ type: 'answer', claim: 'miss' });
  await move(players, { type: 'resign' });
  await move(players);
  await dishonest({ type: 'reveal', ...original });
  for (const p of players) {
    expect(p.now.verdict?.status).toBe('awarded');
    expect(p.now.verdict?.faults[0]?.kind).toBe('false-answer');
    expect(p.now.result?.winners).toEqual([0]);
  }
});

test('card openings are dealer-only, projections and stored tails are recipient-only', async () => {
  const players = await table('color-cards', 3);
  const [host, guest, other] = players as [Browser, Browser, Browser];
  const projected = watchPublic(host);
  const toDealer = watchPublic(guest);
  await move(players, { type: 'draw' });
  await move(players, { type: 'pass' });
  await move(players, { type: 'draw' });
  const action = (await stored(other)).rows.at(-1)!.action!.body;
  expect(Object.keys(action.payload!)).toEqual(['sealed']);
  expect(toDealer.some((item) => item.includes('"salt"'))).toBe(true);
  expect(projected.some((item) => item.includes('"salt"'))).toBe(false);
  for (const p of [guest, other]) {
    const disk = await stored(p);
    const storedText = JSON.stringify(disk);
    expect(
      /"(stock|hands|salt|deal|deliveries|stateHash|entryHash|recycled)":/.test(
        storedText,
      ),
    ).toBe(false);
    for (const row of disk.secrets) {
      const data = row.value as {
        view: { seat: number; hand: number[] };
        event: { drawn: number[]; recipient: number } | null;
      };
      expect(data.view.seat === p.now.seat).toBe(true);
      if (data.event?.recipient !== p.now.seat)
        expect(data.event?.drawn.length ?? 0).toBe(0);
    }
    for (const rival of players.filter((other) => other !== p)) {
      const view = rival.now.view!;
      if (!('hand' in view)) throw new Error('Missing view');
      const hand = JSON.stringify(view.hand);
      expect(
        storedText.includes(hand) || JSON.stringify(p.now).includes(hand),
      ).toBe(false);
    }
  }
});

test('a guest refuses a swapped move, directly and by SYNC after a reload', async () => {
  const players = await table('color-cards');
  const [host, guest] = players as [Browser, Browser];
  await move(players, { type: 'draw' });
  await move(players, { type: 'pass' });
  const port = host.client['session']!.match!.gamePort;
  const decide = port.decide.bind(port);
  port.decide = async (at, action) => {
    if (!action) return decide(at, action);
    const swapped = { type: 'resign' } as const;
    const salt = 'a'.repeat(64);
    const payload = await sealAction(sha, at, swapped, salt);
    return decide(at, { ...action, payload }, { action: swapped, salt });
  };
  const { revision } = guest.now;
  // The direct proposal gets lost, so the first one comes as an answer to the reloaded page.
  host.net.state.lose = 1;
  expect(await guest.client.act({ type: 'draw' })).toBe('accepted');
  await vi.waitFor(() => expect(host.net.state.lose).toBe(0));
  await guest.reload();
  const refused = (s: Snapshot) => s.room?.match?.problem === 'entry-refused';
  await guest.until(refused, 'refused after a reload');
  for (const p of players) {
    expect(p.now.revision).toBe(revision);
    expect(p.now.result).toBeNull();
  }
});

test('a member who leaves after the first turn moved on does not block the table', async () => {
  const players = await table('color-cards', 3, { stack: 'yes' });
  const [host, guest, other] = players as [Browser, Browser, Browser];
  for (const again of [true, false]) {
    await move(players, { type: 'resign' });
    await move(players, { type: 'resign' });
    expect(await host.client.rematch()).toBeNull();
    if (again) await begin(players, 'color-cards');
  }
  const agreed = (first: number) => (s: Snapshot) => {
    const settings = rules.readSettings('color-cards', s.room?.settings);
    return settings?.first === first && settings.options['stack'] === 'yes';
  };
  await guest.until(agreed(2), 'third game');
  await other.client.leave();
  await host.until((s) => s.room?.seats.length === 2, 'two seats');
  guest.client.setReady();
  await host.until((s) => s.room!.seats.every((seat) => seat.ready), 'ready');
  expect(host.client.startMatch()).toBe('not-ready');
  await guest.until(agreed(0), 'new terms');
  await begin([host, guest], 'color-cards');
  expect(host.now.turn).toBe(0);
});

test('a rival who vanishes before any opening is not held against the other seat', async () => {
  const players = await table('fleet');
  const [host, guest] = players as [Browser, Browser];
  await move(players);
  await move(players);
  expect(await guest.client.act({ type: 'resign' })).toBe('accepted');
  for (const p of players)
    await p.until(
      (s) => stable(s) && s.view !== null && 'shots' in s.view && !!s.view.end,
      'resigned',
    );
  guest.client.close();
  await host.until((s) => s.room?.matchStatus === 'paused', 'paused');
  host.clock.skip(4000);
  await vi.waitFor(() =>
    expect(host.client['session']?.['view']?.match.away.length).toBe(1),
  );
  await lab.advance(121000);
  host.clock.skip(121000);
  await host.until((s) => !!s.room?.match?.ended, 'ended');
  // Once with the score of this match already stored, and once more.
  for (let page = 0; page < 3; page++) {
    const { verdict } = await host.until((s) => !!s.verdict, 'verdict ' + page);
    expect(verdict).toMatchObject({ status: 'not-verified', faults: [] });
    await host.reload();
  }
});

/** The person draws and passes, never announcing, until a bot's missed card can be called. */
test('a person calls a missed card while a bot is on turn', async () => {
  const client = new Runtime({
    storage: new Storage(new IDBFactory()),
    thinkMs: 10,
  });
  clients.add(client);
  await client.startLocal('color-cards', [
    { name: 'A' },
    { name: 'B', bot: true },
    { name: 'C', bot: true },
  ]);
  const caught = () => {
    const { view, turn, seat, legal } = client.getSnapshot();
    return (
      !!view &&
      'table' in view &&
      turn !== seat &&
      legal.some(({ type }) => type === 'catch')
    );
  };
  for (let i = 0; i < 2000 && !caught(); i++) {
    const { legal, turn, seat, result, revision } = client.getSnapshot();
    // Bots forget one time in four, so a new match follows one that gave no chance.
    if (result) await client.rematch();
    else if (turn === seat) {
      const move = legal.find((action) => action.type === 'play') ?? legal[0]!;
      await client.act(move);
    } else {
      await until(client, (s) => s.revision > revision, 'bot moves');
    }
  }
  expect(caught()).toBe(true);
  expect(client.getSnapshot().busy).toBe(false);
  expect(await client.act({ type: 'catch' })).toBe('accepted');
});

test('a paced bot waits for the table, also in the next match', async () => {
  const clock = new TestClock();
  const client = new Runtime({
    storage: new Storage(new IDBFactory()),
    clock,
    thinkMs: 0,
    paced: true,
  });
  clients.add(client);
  await client.startLocal('checkers', [
    { name: 'A', bot: true },
    { name: 'B', bot: true },
  ]);
  const quiet = () => new Promise((resolve) => setTimeout(resolve, 100));
  await quiet();
  expect(client.getSnapshot().revision).toBe(0);
  client.shown(0);
  await until(client, (s) => s.revision === 1, 'bot moves');
  client.shown(40);
  await client.changeGame('checkers');
  await quiet();
  expect(client.getSnapshot().revision).toBe(0);
});

test('an illegal layout or one failed write does not stop a local match', async () => {
  const storage = new Storage(new IDBFactory());
  const client = new Runtime({ storage, thinkMs: 0 });
  clients.add(client);
  await client.startLocal('fleet', [{ name: 'A' }, { name: 'B', bot: true }]);
  const ship = { at: 0, direction: 'across' } as const;
  const layout = vessels.map(() => ship);
  expect(await client.act({ type: 'place', layout })).toBe('illegal-action');
  expect(client.getSnapshot().waiting).not.toContain('storage');
  const update = storage.update.bind(storage);
  let writes = 0;
  storage.update = (key, change) =>
    change && ++writes === 2
      ? Promise.reject(new Error('Disk'))
      : update(key, change);
  expect(await client.act({ type: 'place' })).toBe('accepted');
  await until(client, (s) => s.waiting.includes('storage'), 'bot write fails');
  client.retryConnection();
  const after = await until(client, (s) => s.revision === 2, 'bot goes on');
  expect(after.waiting).not.toContain('storage');
});

test('storage opens again after a failure and after the browser closed it', async () => {
  const factory = new IDBFactory();
  const open = factory.open.bind(factory);
  let fails = 1;
  factory.open = (name, version) => {
    if (fails-- > 0) throw new Error('No disk');
    return open(name, version);
  };
  const storage = new Storage(factory);
  await expect(storage.update('key', () => 1)).rejects.toThrow();
  expect(await storage.update('key', () => 2)).toBe(2);
  // Closes every open connection, as another version of the page would.
  await new Promise((resolve) => {
    factory.deleteDatabase('masa-runtime').onsuccess = resolve;
  });
  expect(await storage.update('key', () => 3)).toBe(3);
});

test('two fleets placed at the same time both arrive as chosen', async () => {
  const players = await table('fleet');
  const chosen = players.map(() => placeFleet(random));
  await Promise.all(
    players.map((p, i) => p.client.act({ type: 'place', layout: chosen[i]! })),
  );
  for (const [i, p] of players.entries()) {
    const { view } = await p.until(
      (s) => stable(s) && s.revision === 2,
      'both placed',
    );
    if (!view || !('shots' in view)) throw new Error('Missing fleet');
    expect(view.own?.layout).toEqual(chosen[i]);
  }
});

const squares = (events: readonly unknown[]) =>
  (events as { action: { from: number; to: number } }[]).map(({ action }) => [
    action.from,
    action.to,
  ]);

test('a chess match on this device keeps every move through a reload', async () => {
  const storage = new Storage(new IDBFactory());
  const options = { storage };
  const before = new Runtime(options);
  await before.startLocal('chess', [{ name: 'A' }, { name: 'B' }]);
  for (const [from, to] of [
    [12, 28],
    [52, 36],
    [6, 21],
  ] as const)
    expect(await before.act({ type: 'move', from, to })).toBe('accepted');
  const past = before.getSnapshot().past;
  expect(squares(past)).toEqual([
    [12, 28],
    [52, 36],
    [6, 21],
  ]);
  before.close();
  const after = new Runtime(options);
  clients.add(after);
  expect(await after.restoreLocal()).toBe(true);
  expect(after.getSnapshot().past).toEqual(past);
});

test('a chess match in a room has every move again after a reload', async () => {
  const players = await table('chess');
  const guest = players[1]!;
  for (let i = 0; i < 4; i++) await move(players);
  const past = guest.now.past;
  expect(past).toHaveLength(4);
  await guest.reload();
  for (const p of players)
    await p.until((s) => stable(s) && s.revision === 4, 'resume');
  expect(guest.now.past).toEqual(past);
});
