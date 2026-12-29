import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { expect, test } from 'vitest';
import { Storage } from '@masa/storage';
import {
  clients,
  until,
  bots,
  games,
  Browser,
  stable,
  table,
  play,
} from './browser.test-helper';
import { Runtime } from './index';
import type { Rules } from './index';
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
