import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { startLab } from '../../../workers/signaling/test/lab';
import type { Lab } from '../../../workers/signaling/test/lab';
import { Player, playing, toy } from '../test/service';

let lab: Lab;
beforeAll(async () => {
  lab = await startLab();
});
afterAll(() => lab.stop());
afterEach(() => {
  for (const { session } of Player.all.splice(0)) session.close();
});

async function atTheDoor() {
  const host = new Player(lab, 'Host');
  const { code } = await host.session.createRoom({
    playerName: 'Host',
    ...toy,
  });
  const guest = new Player(lab, 'Guest');
  await guest.session.joinByCode({ code: code!, playerName: 'Guest' });
  await guest.until('the knock', ({ knockUntil }) => knockUntil !== null);
  await host.until('a knock', ({ knocks }) => knocks.length === 1);
  return { host, guest, code: code! };
}
const pass = async (players: readonly Player[], ms: number) => {
  await lab.advance(ms);
  for (const { clock } of players) clock.skip(ms);
};

describe('a knock', () => {
  test('that nobody answers ends for both, and the visitor can knock again', async () => {
    const { host, guest, code } = await atTheDoor();
    await pass([host, guest], 61_000);
    const { service, code: known } = await guest.until(
      'an end',
      ({ service }) => service?.state === 'stopped',
    );
    expect(service).toMatchObject({ reason: 'unanswered' });
    expect(guest.now.knockUntil).toBeNull();
    expect(known).toBe(code);
    // The owner has no button left that does nothing.
    await host.until('no knock', ({ knocks }) => knocks.length === 0);

    await guest.session.joinByCode({ code, playerName: 'Guest' });
    const { knocks } = await host.until(
      'another knock',
      ({ knocks }) => knocks.length === 1,
    );
    host.session.admit(knocks[0]!.id, true);
    await guest.until('the table', ({ gameId }) => gameId === 'toy');
  });

  test('is gone for the owner in time also if the visitor vanished', async () => {
    const { host, guest } = await atTheDoor();
    guest.net.state.down = true;
    guest.session['client']!['socket']!.onclose = null;
    await pass([host], 61_000);
    await host.until('no knock', ({ knocks }) => knocks.length === 0);
  });

  test('outlives a lost connection, and is still one knock', async () => {
    const { host, guest } = await atTheDoor();
    const [knock] = host.now.knocks;
    guest.net.cut();
    await host.until('gone for a moment', ({ knocks }) => knocks.length === 0);
    const { knocks } = await host.until(
      'back at the door',
      ({ knocks }) => knocks.length === 1,
    );
    expect(knocks).toEqual([knock]);
    expect(guest.now.knockUntil).toBe(knock!.until);
    host.session.admit(knock!.id, true);
    await guest.until('the table', ({ gameId }) => gameId === 'toy');
    expect(host.now.seats).toHaveLength(2);
  });

  test('that was answered while the visitor was cut off gives the seat', async () => {
    const { host, guest } = await atTheDoor();
    // The yes never arrives.
    guest.session['client']!['socket']!.onmessage = null;
    host.session.admit(host.now.knocks[0]!.id, true);
    await host.until('a new seat', ({ seats }) => seats.length === 2);
    guest.net.cut();
    await guest.until('the table', ({ gameId }) => gameId === 'toy');
    expect(host.now.seats).toHaveLength(2);
  });

  test('after a reload is over, which is not the end of the room', async () => {
    const { guest, code } = await atTheDoor();
    guest.session.close();
    guest.open();
    expect(await guest.session.resume()).toBe(true);
    const { service } = await guest.until(
      'an answer',
      ({ service }) => service?.state === 'stopped',
    );
    expect(service).toMatchObject({ reason: 'unanswered' });
    expect(guest.now.code).toBe(code);
  });
});

test.each([
  ['an emoji on the limit', 'a'.repeat(23) + '😀😀', 'a'.repeat(23)],
  ['a family that does not fit', '👨‍👩‍👧‍👦👨‍👩‍👧‍👦👨‍👩‍👧‍👦', '👨‍👩‍👧‍👦👨‍👩‍👧‍👦'],
  ['right to left with marks', '\u200fدانا\u200f', 'دانا'],
  ['a direction override', 'Ada\u202ekbi', 'Adakbi'],
  ['a tab and a line break', 'Ada\tNur\n', 'Ada Nur'],
  ['much space', '  Ada    Nur  ', 'Ada Nur'],
  ['letters in two parts', 'I\u0307s\u0327', 'İş'],
])('a name with %s is taken', async (_, name, shown) => {
  const host = new Player(lab, 'Host');
  await host.session.createRoom({ playerName: name, ...toy });
  const { seats } = await host.until('seated', ({ seats }) => !!seats.length);
  expect(seats[0]!.name).toBe(shown);
});

test('a player who is still coming in is not one whose connection broke', async () => {
  const host = new Player(lab, 'Host');
  const { secret } = await host.session.createRoom({
    playerName: 'Host',
    ...toy,
  });
  const states: string[] = [];
  host.session.subscribe(({ seats }) => {
    const seat = seats[1];
    const state = !seat
      ? 'none'
      : seat.connected
        ? 'here'
        : seat.joining
          ? 'joining'
          : 'lost';
    if (states.at(-1) !== state) states.push(state);
  });
  const guest = new Player(lab, 'Guest');
  const input = { roomId: host.now.room!, secret, playerName: 'Guest' };
  await guest.session.joinByInvite(input);
  await host.until('linked', ({ seats }) => !!seats[1]?.connected);
  expect(states).toEqual(['none', 'joining', 'here']);

  guest.net.state.down = true;
  guest.net.cut();
  await host.until('lost', ({ seats }) => !seats[1]?.connected);
  expect(host.now.seats[1]).toMatchObject({ joining: false });
  guest.net.state.down = false;
  await host.until('back', ({ seats }) => !!seats[1]?.connected);
  // Whoever takes the freed chair is new again.
  await guest.session.leaveRoom();
  await host.until('free', ({ seats }) => seats.length === 1);
  states.length = 0;
  const next = new Player(lab, 'Next');
  await next.session.joinByInvite({ ...input, playerName: 'Next' });
  await host.until('linked', ({ seats }) => !!seats[1]?.connected);
  expect(states).not.toContain('lost');
});

test('a visitor of a running match knows that it is not theirs', async () => {
  const players = await playing(lab, 2);
  expect(players.map(({ now }) => now.visiting)).toEqual([false, false]);
  const [host] = players as [Player];
  const late = new Player(lab, 'Late');
  await late.session.joinByInvite({
    roomId: host.now.room!,
    secret: host.now.invite!.secret,
    playerName: 'Late',
  });
  const { gameId } = await late.until('a seat', ({ visiting }) => visiting);
  expect(gameId).toBeNull();
});

test('a command that cannot reach the room says so', async () => {
  const host = new Player(lab, 'Host');
  await host.session.createRoom({ playerName: 'Host', ...toy });
  await host.until('seated', ({ seats }) => seats.length === 1);
  expect(host.session.lock(true)).toBe(true);
  await host.until('locked', ({ locked }) => locked);
  host.net.state.down = true;
  host.net.cut();
  expect(host.session.lock(false)).toBe(false);
  expect(host.session.rotateInvite()).toBe(false);
  expect(host.session.removeSeat(1)).toBe(false);
  expect(host.session.admit('x', true)).toBe(false);
});
