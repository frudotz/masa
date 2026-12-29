import { describe, expect, test } from 'vitest';
import {
  Browser,
  begin,
  games as plain,
  lab,
  moveTiles,
  settled,
} from './browser.test-helper';
import { optionsFor } from './rules';
import type { GameId, Rules, Snapshot } from './index';

/*
 * What can happen to a room besides playing, for each of the ten games: the same steps with every
 * game, over the relay. Whole matches with random players are in soak.test.ts.
 */
/** Rules other than the usual ones, so that a lost choice shows. */
const games: readonly (readonly [GameId, Rules, GameId])[] = [
  ['chess', {}, 'backgammon'],
  ['checkers', {}, 'chess'],
  ['fleet', { hit: 'pass' }, 'checkers'],
  ['color-cards', { stack: 'yes' }, 'fleet'],
  ['race-board', { tries: 1, hit: 'pass', block: 'yes' }, 'color-cards'],
  ['backgammon', { target: 3, mars: 3 }, 'race-board'],
  ['okey', { points: 10, colour: 'yes' }, 'okey-101'],
  ['okey-101', { form: 'solo', hands: 3, rising: 'yes' }, 'batak'],
  ['pisti', { target: 101 }, 'okey'],
  ['batak', { form: 'pairs', hands: 5 }, 'pisti'],
];
test('all ten games are here', () => {
  const listed = games.map(([game]) => game).sort();
  const all = [...plain, 'okey', 'okey-101', 'pisti', 'batak'].sort();
  expect(listed).toEqual(all);
});

async function room(game: GameId, options?: Rules) {
  const players = [new Browser(), new Browser()] as const;
  const [host, guest] = players;
  const { secret } = await host.client.createRoom(game, 'Ada', options);
  const roomId = host.now.room!.room!;
  await guest.client.joinByInvite({ roomId, secret, playerName: 'Can' });
  await guest.until((s) => s.game === game, 'join');
  return players;
}
const over = (s: Snapshot) => s.room?.matchStatus === 'finished';
/** Somebody gives up. In Fleet both then open their layouts, which the table does by itself. */
async function resign(by: Browser, players: Browser[]) {
  expect(await by.client.act({ type: 'resign' })).toBe('accepted');
  await settled(players);
  while (!over(players[0]!.now)) await moveTiles(players);
  return Promise.all(players.map((p) => p.until(over, 'the end')));
}
/** Time for the room and for all pages. A wait ends only if it is not longer than the step. */
async function pass(players: readonly Browser[], ms: number) {
  await lab.advance(ms);
  for (const { clock } of players) clock.skip(ms);
  await new Promise((resolve) => setTimeout(resolve, 30));
}
async function offline({ net }: Browser, down: boolean) {
  net.state.down = down;
  if (down) net.cut();
}

describe.each(games)('%s', (game, rules, next) => {
  test('goes from room to match, through reloads, a rematch and another game', async () => {
    const options = optionsFor(game, rules)!;
    expect(options).toMatchObject(rules);
    const pair = await room(game, options);
    const players = [...pair];
    const [host, guest] = pair;
    expect(guest.now.rules).toEqual(options);
    expect(host.client.startMatch()).toBe('not-ready');
    await begin(players, game);
    await moveTiles(players);
    await guest.reload();
    await settled(players);
    await moveTiles(players);
    await host.reload();
    await settled(players);
    await moveTiles(players);
    expect(players.map(({ now }) => now.rules)).toEqual([options, options]);
    // Nobody changes the table under a running match.
    expect(await host.client.changeGame(next)).toBe('match-running');
    expect(await host.client.rematch()).toBe('match-running');
    expect(await guest.client.changeGame(next)).toBe('not-owner');

    const { first } = host.now.room!.settings as { first: number };
    const [one, two] = await resign(guest, players);
    expect(one!.result).toEqual(two!.result);
    expect(one!.result).not.toBeNull();

    // Two presses at once are one new table, and nobody has said yes to it yet.
    const again = [host.client.rematch(), host.client.rematch()];
    expect(await Promise.all(again)).toContain(null);
    await guest.until(
      (s) => s.room?.matchStatus === 'lobby' && s.game === game,
      'the next table',
    );
    expect(guest.now.rules).toEqual(options);
    expect(host.client.startMatch()).toBe('not-ready');
    await begin(players, game);
    const settings = host.now.room!.settings as { first: number };
    expect(settings.first).not.toBe(first);
    await moveTiles(players);
    await resign(host, players);

    expect(await host.client.changeGame(next)).toBeNull();
    await begin(players, next);
    await moveTiles(players);
    expect(guest.now.game).toBe(next);
    expect(guest.now.rules).toEqual(optionsFor(next));
  });

  test.each(['host', 'guest'] as const)(
    'ends for the other one when the %s leaves for good',
    async (who) => {
      const pair = await room(game);
      const players = [...pair];
      await begin(players, game);
      await moveTiles(players);
      const [left, stays] = who === 'host' ? pair : [pair[1], pair[0]];
      await left.client.leave();
      expect(left.now.room).toBeNull();
      for (const ms of [5_000, 40_000, 121_000])
        if (!over(stays.now)) await pass([stays], ms);
      await stays.until(over, 'the end');
      // Whoever stays has the room now, and it can be used again.
      await stays.until(
        ({ room }) =>
          room!.seats.length === 1 && room!.seats[0]!.role === 'host',
        'the room',
      );
      expect(await stays.client.changeGame(next)).toBeNull();
      await stays.until((s) => s.game === next, 'another table');
    },
  );

  test('waits for a player without a connection, but not for ever', async () => {
    const pair = await room(game);
    const players = [...pair];
    const [host, guest] = pair;
    await begin(players, game);
    await moveTiles(players);
    // A blink, then a minute, such as a phone in a pocket.
    await offline(guest, true);
    await offline(guest, false);
    await offline(guest, true);
    for (const ms of [5_000, 55_000]) await pass(players, ms);
    await host.until((s) => s.room?.matchStatus === 'paused', 'a pause');
    await offline(guest, false);
    for (const ms of [5_000, 10_000]) await pass(players, ms);
    await settled(players);
    await moveTiles(players);
    // Longer than the match can wait.
    await offline(guest, true);
    for (const ms of [5_000, 10_000, 121_000]) await pass(players, ms);
    await host.until(over, 'the end without the guest');
    await offline(guest, false);
    guest.client.retryConnection();
    for (const ms of [5_000, 20_000, 120_000]) await pass(players, ms);
    await guest.until(over, 'the guest knows too');
    expect(host.now.result).toEqual(guest.now.result);
    expect(await host.client.rematch()).toBeNull();
    await begin(players, game);
  });
});

test('no relay quota: the lobby says until when, and the room works the next day', async () => {
  const day = 86_400_000;
  const { rows } = await lab.budget();
  const ledger = JSON.parse(rows[0]!) as { relay: Record<string, number> };
  const all = Object.keys(ledger.relay).map((key) => [key, 1e9]);
  await lab.writeLedger(
    JSON.stringify({ ...ledger, relay: Object.fromEntries(all) }),
  );
  const [host, guest] = [new Browser(), new Browser()];
  const { secret } = await host.client.createRoom('chess', 'Ada');
  const roomId = host.now.room!.room!;
  await guest.client.joinByInvite({ roomId, secret, playerName: 'Can' });
  const players = [host, guest];
  for (const player of players) {
    const { room, waiting } = await player.until(
      (s) => s.room?.mode === 'quota-exhausted',
      'no quota',
    );
    expect(waiting).toContain('quota');
    const { resetAt } = room!.obstacle as { resetAt: number };
    // Midnight UTC of the room, told in the time of this device.
    const midnight = resetAt + lab.now() - player.clock.now();
    expect(Math.abs(((midnight + day / 2) % day) - day / 2)).toBeLessThan(
      2_000,
    );
  }
  expect(host.client.startMatch()).toBe('not-ready');
  // The lab starts at 20:00 UTC.
  await lab.advance(4 * 3_600_000 + 60_000);
  for (const { clock } of players) clock.skip(4 * 3_600_000 + 60_000);
  await begin(players, 'chess');
  await moveTiles(players);
});

test.each([0, 2, 5, 10, 20])(
  'the host starts %i ms after somebody else has begun to join',
  async (ms) => {
    const [host, guest] = await room('color-cards');
    guest.client.setReady();
    await host.until(
      (s) => s.room!.seats.every((p) => p.ready && p.connected),
      'ready',
    );
    const late = new Browser();
    const { secret } = host.now.room!.invite!;
    const roomId = host.now.room!.room!;
    const joining = late.client.joinByInvite({
      roomId,
      secret,
      playerName: 'Nur',
    });
    await new Promise((resolve) => setTimeout(resolve, ms));
    const refused = host.client.startMatch();
    await joining;
    await late.until((s) => s.room!.seats.length === 3, 'a seat');
    if (refused) {
      // The newcomer sits there already, so the host waits for three.
      expect(refused).toBe('not-ready');
      await late.until((s) => s.game === 'color-cards', 'the table');
      late.client.setReady();
      await host.until(
        (s) => s.room!.seats.every((p) => p.ready && p.connected),
        'all ready',
      );
      expect(host.client.startMatch()).toBeNull();
      return settled([host, guest, late]);
    }
    const started = (s: Snapshot) => s.room?.matchStatus === 'playing';
    for (let tries = 0; tries < 40 && !started(host.now); tries++)
      await new Promise((resolve) => setTimeout(resolve, 25));
    if (!started(host.now)) {
      // The roster changed under the start. It is given up, and the host can press again.
      await late.until((s) => s.game === 'color-cards', 'the table');
      late.client.setReady();
      for (const { clock } of [host, guest, late]) clock.skip(15_000);
      await host.until(
        (s) => s.room!.seats.every((p) => p.ready && p.connected),
        'all ready',
      );
      expect(host.client.startMatch()).toBeNull();
      return settled([host, guest, late]);
    }
    await settled([host, guest]);
    await moveTiles([host, guest]);
    expect(late.now.room!.visiting).toBe(true);
  },
);
