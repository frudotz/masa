import { describe, expect, test } from 'vitest';
import { RELAY_FRAME_LIMIT } from '@masa/protocol';
import { Browser, begin, play, settled } from './browser.test-helper';
import type { Rules } from './index';

/** One Wi-Fi: the room service sees one address. */
let homes = 0;
const home = () => `198.51.100.${++homes}`;

async function full(size: number, by: 'link' | 'code', rules?: Rules) {
  const address = home();
  const players = Array.from({ length: size }, () => new Browser(address));
  const [host, ...guests] = players as [Browser, ...Browser[]];
  const { secret, code } = await host.client.createRoom(
    'color-cards',
    'P0',
    rules,
  );
  const roomId = host.now.room!.room!;
  if (by === 'link')
    // Everybody opens the link at the same moment.
    await Promise.all(
      guests.map((guest, i) =>
        guest.client.joinByInvite({
          roomId,
          secret,
          playerName: 'P' + (i + 1),
        }),
      ),
    );
  else
    for (const [i, guest] of guests.entries()) {
      const playerName = 'P' + (i + 1);
      await guest.client.joinByCode({ code: code!, playerName });
      const { room } = await host.until((s) => !!s.room?.knocks[0], 'knock');
      host.client.admit(room!.knocks[0]!.id, true);
      await host.until((s) => s.room?.seats.length === i + 2, 'seat');
    }
  return players;
}
const entries = (players: readonly Browser[]) =>
  players.reduce((n, { net }) => n + net.state.requests + net.state.sockets, 0);

describe.each([4, 6])('%i people behind one address', (size) => {
  test.each(['link', 'code'] as const)('all get in by %s', async (by) => {
    const players = await full(size, by);
    await begin(players, 'color-cards');
    expect(players.map(({ now }) => now.names.length)).toEqual(
      players.map(() => size),
    );
    // One request and one socket each: well below the 30 a minute of ENTER_RATE.
    expect(entries(players)).toBe(2 * size);
  });

  test('play a whole match over the relay, with everybody reloading once', async () => {
    const players = await full(size, 'link');
    await begin(players, 'color-cards');
    let moves = 0;
    const frames = await play(players, async () => {
      // In the same minute, as after a shared loss of the Wi-Fi.
      if (++moves !== 5) return;
      await Promise.all(players.map((player) => player.reload()));
      await settled(players);
      expect(entries(players)).toBe(4 * size);
    });
    const largest = Math.max(
      ...players.flatMap(({ net }) => net.state.frames.map((f) => f.length)),
    );
    expect(largest).toBeLessThanOrEqual(RELAY_FRAME_LIMIT);
    if (process.env['MEASURE'])
      console.log(JSON.stringify({ size, moves, frames, largest }));
  });
});
