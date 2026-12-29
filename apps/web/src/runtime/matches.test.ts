import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { expect, test } from 'vitest';
import { Storage } from '@masa/storage';
import {
  lab,
  clients,
  until,
  bots,
  games,
  Browser,
  stable,
  table,
  meter,
  play,
  moveTiles,
  pairs,
  spades,
} from './browser.test-helper';
import { Runtime } from './index';
import type { GameId, Rules } from './index';
import type { OkeyView } from '@masa/game-okey';
import type { Okey101View } from '@masa/game-okey-101';
import type { PistiView } from '@masa/game-pisti';
import * as rules from './rules';
import { Replay } from './replay';

test.each([...games, 'okey', 'okey-101', 'pisti', 'batak'] as const)(
  'local %s finishes with only projected bot inputs',
  async (game) => {
    const storage = new Storage(new IDBFactory());
    const client = new Runtime({ storage, thinkMs: 0 });
    clients.add(client);
    await client.startLocal(
      game,
      bots(rules.isTileGame(game) || game === 'batak' ? 4 : 2),
    );
    const end = await until(client, (s) => !!s.result, 'bots finish');
    expect(end.revision).toBeGreaterThan(1);
    expect(end.room).toBeNull();
    expect(end.seat).toBeNull();
    await client.rematch();
    const next = client.getSnapshot();
    expect(next.order[next.turn!]).toBe(1);
    expect(next.result).toBeNull();
  },
);

test.each([
  ...games.map((game) => [game, 2, undefined] as const),
  ['color-cards', 4, { stack: 'yes' }] as const,
  ...[3, 4].flatMap((n) =>
    (['color-cards', 'race-board'] as const).map(
      (game) => [game, n, undefined] as const,
    ),
  ),
])(
  'workerd %s %i %o',
  async (game, n, options?: Rules) => {
    const players = await table(game, n, options);
    expect(await play(players)).toBeLessThan(40 * 300);
  },
  120000,
);

/** Until somebody at the table can move, or the match is over. Bots move by themselves. */
test.each([2, 3] as const)(
  'workerd backgammon target 5 mars %i resumes between games',
  async (mars) => {
    const players = await table('backgammon', 2, { target: 5, mars });
    const [host, guest] = players as [Browser, Browser];
    let games = 0;
    let openingRoll: number | undefined;
    const frames = await play(players, async () => {
      const { view, revision } = host.now;
      const roll = (host.client['port'] as Replay)['round']?.roll;
      if (openingRoll !== undefined) {
        expect(roll).toBe(openingRoll + 1);
        expect(view).toMatchObject({
          opening: [expect.any(Number), null],
          rolled: null,
        });
        openingRoll = undefined;
      }
      if (!view || !rules.tavlaBreak(view)) return;
      openingRoll = roll;
      expect(openingRoll).toBeGreaterThan(1);
      games++;
      if (games !== 1) return;
      expect(guest.now.view).toEqual(view);
      await guest.reload();
      for (const p of players)
        await p.until(
          (s) => stable(s) && s.revision === revision,
          'resume between games',
        );
      expect(guest.now.view).toEqual(view);
      expect((guest.client['port'] as Replay)['round']?.roll).toBe(openingRoll);
      expect(guest.now.rules).toEqual({ target: 5, mars });
    });
    expect(games).toBeGreaterThanOrEqual(1);
    expect(frames).toBeLessThanOrEqual(40 * 300);
  },
  120000,
);

test.each(['pass', 'again'] as const)(
  'workerd race-board blocks with four players (hit: %s)',
  async (hit) => {
    const players = await table('race-board', 4, {
      tries: 3,
      hit,
      block: 'yes',
    });
    expect(await play(players)).toBeLessThanOrEqual(40 * 300);
  },
  120000,
);

test.each<readonly [GameId, number, Rules?]>([
  ...(['okey', 'okey-101', 'pisti', 'batak'] as const).flatMap((game) =>
    [2, 3, 4].map((n) => [game, n] as const),
  ),
  ['okey', 4, { points: 20, colour: 'yes' }],
  ['okey-101', 4, { form: 'solo', hands: 9, rising: 'yes' }],
  // Partners: two people sit opposite each other, three leave one pair of opponents.
  ['okey-101', 2, { form: 'pairs', hands: 3, rising: 'no' }],
  ['okey-101', 3, { form: 'pairs', hands: 3, rising: 'yes' }],
  ['okey-101', 4, { form: 'pairs', hands: 9, rising: 'yes' }],
  ...[2, 3, 4].map((n) => ['batak', n, pairs] as const),
  ['batak', 2, spades],
  ['batak', 4, { ...spades, hands: 11 }],
])(
  'workerd %s %i %o',
  async (game, n, options) => {
    const players = await table(game, n, options);
    const [host] = players as [Browser];
    const stats = meter(players);
    const people = new Array<boolean>(rules.chairs(game, n)).fill(false);
    expect(host.now.bots).toEqual(
      n === 2 && (rules.isTileGame(game) || game === 'batak')
        ? [false, true, false, true]
        : people.map((_, seat) => seat >= n),
    );
    let count = 0;
    while (!host.now.result) {
      if (count % 12 === 11) {
        await lab.advance(61000);
        for (const p of players) p.clock.skip(61000);
      }
      await moveTiles(players);
      count++;
    }
    for (const p of players) {
      expect(p.now.result).toEqual(host.now.result);
      expect(p.net.state.errors.filter((code) => code !== 'offline')).toEqual(
        [],
      );
    }
    const frames = players.reduce(
      (sum, p) => sum + p.net.state.frames.length,
      0,
    );
    expect(frames).toBeLessThan(40 * 300);
    if (process.env['MEASURE'])
      console.log({
        game,
        ...options,
        people: n,
        decisions: count,
        entries: host.now.revision,
        hands: (host.now.view as OkeyView | Okey101View | PistiView).table.hand,
        frames,
        kinds: stats.counts,
      });
  },
  120000,
);
