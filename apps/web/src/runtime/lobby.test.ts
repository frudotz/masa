import { expect, test } from 'vitest';
import { Browser, begin, moveTiles, settled } from './browser.test-helper';
import type { Snapshot } from './index';

const five = { form: 'pairs', hands: 5 };
async function lobby() {
  const [host, guest] = [new Browser(), new Browser()];
  const { secret } = await host.client.createRoom('batak', 'A', five);
  const roomId = host.now.room!.room!;
  await guest.client.joinByInvite({ roomId, secret, playerName: 'B' });
  await guest.until((s) => s.game === 'batak', 'join');
  return [host, guest] as const;
}
const isReady = (s: Snapshot) =>
  s.room?.seats.length === 2 &&
  s.room.seats.every(({ ready, connected }) => ready && connected);

test('the table is still laid after the host reloads in the lobby', async () => {
  const players = await lobby();
  const [host, guest] = players;
  guest.client.setReady();
  await host.until(isReady, 'ready');
  await host.reload();
  // The guest said yes to these very terms, so nobody has to press anything again.
  const { rules, game } = await host.until(isReady, 'ready again');
  expect({ rules, game }).toEqual({ rules: five, game: 'batak' });
  expect(host.client.startMatch()).toBeNull();
  await settled([...players]);
  expect(guest.now.rules).toEqual(five);
});

test('a reload keeps the newest table, and never one over a running match', async () => {
  const players = await lobby();
  const [host] = players;
  await host.client.changeGame('pisti');
  await host.reload();
  await host.until((s) => s.game === 'pisti', 'the other game');
  await begin([...players], 'pisti');
  await moveTiles([...players]);
  const start = host.now.room!.match!.start;
  await host.reload();
  await settled([...players]);
  expect(host.now.room!.match!.start).toBe(start);
  // The next match: with the other first seat, also after a reload.
  const guest = players[1];
  expect(await guest.client.act({ type: 'resign' })).toBe('accepted');
  for (const p of players) await p.until((s) => !!s.result, 'result');
  expect(await host.client.rematch()).toBeNull();
  await host.until((s) => !s.room?.match, 'new table');
  const { settings } = host.now.room!;
  expect(settings).toMatchObject({ first: 1 });
  await host.reload();
  const next = await host.until((s) => !!s.game, 'the same table');
  expect(next.room!.settings).toEqual(settings);
});
