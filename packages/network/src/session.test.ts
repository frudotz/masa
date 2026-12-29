import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  test,
  vi,
} from 'vitest';
import { Database, seatStore } from '@masa/lobby';
import { startLab } from '../../../workers/signaling/test/lab';
import type { Lab } from '../../../workers/signaling/test/lab';
import { gather, play, Player, playing, toy } from '../test/service';

let lab: Lab;
beforeAll(async () => {
  lab = await startLab();
});
afterAll(() => lab.stop());
/** The room cuts off seats that often send what it refuses, so a correct client never does. */
afterEach(() => {
  for (const { net, name, session } of Player.all.splice(0)) {
    session.close();
    const faults = net.state.errors.filter((code) => code !== 'offline');
    expect(faults, name).toEqual([]);
  }
});

const results = (players: readonly Player[]) =>
  players.map(({ now }) => now.match?.result);

describe('a table over the relay, on local workerd', () => {
  test.each([2, 3, 4])('%i seats play to the result', async (size) => {
    const players = await playing(lab, size);
    expect(players[1]!.now.mode).toBe('relay');
    await play(players);
    const [result] = results(players);
    expect(result?.winners).toHaveLength(1);
    expect(results(players)).toEqual(players.map(() => result));
    expect(players[0]!.now.matchStatus).toBe('finished');
  });

  test('a new match gets a new id, and needs a new yes to the same terms', async () => {
    const players = await playing(lab, 2);
    await play(players);
    const { start } = players[0]!.now.match!;
    const [host, guest] = players as [Player, Player];
    expect(host.session.nextGame(toy)).toBeNull();
    for (const player of players)
      await player.until(
        'the table again',
        ({ match, gameId }) => match === null && gameId === 'toy',
      );
    // Long enough for a yes that was kept to arrive.
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(host.now.seats[1]!.ready).toBe(false);
    expect(guest.now.seats[1]!.ready).toBe(false);
    expect(host.session.startMatch()).toBe('not-ready');
    guest.session.setReady(true);
    await host.until('ready', ({ seats }) => seats[1]!.ready);
    expect(host.session.startMatch()).toBeNull();
    for (const player of players)
      await player.until(
        'a new match',
        ({ match }) => match !== null && match.start !== start,
      );
    await play(players, 2);
  });

  test('a visitor with a code knocks, and the owner lets them in', async () => {
    const host = new Player(lab, 'Host');
    const { code } = await host.session.createRoom({
      playerName: 'Host',
      ...toy,
    });
    const guest = new Player(lab, 'Guest');
    await guest.session.joinByCode({ code: code!, playerName: ' Guest ' });
    await guest.until('the knock', ({ knockUntil }) => knockUntil !== null);
    const { knocks } = await host.until(
      'a knock',
      ({ knocks }) => knocks.length === 1,
    );
    expect(knocks[0]!.name).toBe('Guest');
    host.session.admit(knocks[0]!.id, true);
    await guest.until('the table', ({ gameId }) => gameId === 'toy');
    guest.session.setReady(true);
    await host.until(
      'a ready guest',
      ({ seats }) => seats[1]?.ready === true && seats[1].connected,
    );
    expect(host.session.startMatch()).toBeNull();
    await guest.until(
      'playing',
      ({ matchStatus }) => matchStatus === 'playing',
    );
    await play([host, guest], 2);
  });

  test('a refused knock stops and clears the deadline on local workerd', async () => {
    const host = new Player(lab, 'Host');
    const { code } = await host.session.createRoom({
      playerName: 'Host',
      ...toy,
    });
    const guest = new Player(lab, 'Guest');
    await guest.session.joinByCode({ code: code!, playerName: 'Guest' });
    await guest.until('the knock', ({ knockUntil }) => knockUntil !== null);
    const { knocks } = await host.until(
      'the knock',
      ({ knocks }) => knocks.length === 1,
    );
    host.session.admit(knocks[0]!.id, false);
    await guest.until('refused', ({ service }) => service?.state === 'stopped');
    expect(guest.now.knockUntil).toBeNull();
    expect(guest.net.state.errors.splice(0)).toEqual(['refused']);
  });

  test('errors say what happened', async () => {
    const guest = new Player(lab, 'Guest');
    const secret = 'A'.repeat(22);
    const input = { roomId: 'A'.repeat(24), secret, playerName: 'Guest' };
    await expect(guest.session.joinByInvite(input)).rejects.toMatchObject({
      code: 'refused',
    });
    expect(await guest.session.resume()).toBe(false);
    guest.net.state.down = true;
    await expect(guest.session.joinByInvite(input)).rejects.toMatchObject({
      code: 'unreachable',
    });
  });
});

/**
 * The room knows of the absence, so its 30 s have begun. A guest shows the pause earlier, from what
 * it sees itself.
 */
const told = (players: readonly Player[]) =>
  vi.waitFor(() => {
    const views = players.map(({ session }) => session['view']);
    expect(views.some((view) => view?.match.away.length === 1)).toBe(true);
  });

describe('recovery', () => {
  test('host and guest reload during a match and go on', async () => {
    const players = await playing(lab, 3);
    await play(players, 2);
    for (const index of [0, 2]) {
      const player = players[index]!;
      player.session.close();
      player.open();
      expect(await player.session.resume()).toBe(true);
      for (const other of players)
        await other.until(
          'playing again',
          ({ matchStatus, match }) =>
            matchStatus === 'playing' && !match!.pending,
        );
      await play(players, 2);
    }
    expect(players[1]!.now.match!.revision).toBe(6);
  });

  test('a broken connection comes back without the player', async () => {
    const players = await playing(lab, 2);
    const guest = players[1]!;
    guest.net.cut();
    await guest.until('paused', ({ matchStatus }) => matchStatus === 'paused');
    guest.clock.skip(1_000);
    for (const player of players)
      await player.until(
        'playing again',
        ({ matchStatus }) => matchStatus === 'playing',
      );
    await play(players, 2);
  });

  test('a second tab takes the seat, and the first one stops', async () => {
    const players = await playing(lab, 2);
    const guest = players[1]!;
    await play(players, 1);
    const old = guest.session;
    const requests = guest.net.state.requests;
    guest.open();
    await guest.session.resume();
    await guest.until(
      'playing',
      ({ matchStatus }) => matchStatus === 'playing',
    );
    expect(old.getSnapshot().service).toEqual({
      state: 'stopped',
      reason: 'replaced',
      resetAt: null,
    });
    guest.clock.skip(200_000);
    await play(players, 3);
    expect(guest.net.state.requests).toBe(requests + 1);
  });

  test('three seats lose a guest and go on after both agree', async () => {
    const players = await playing(lab, 3);
    await play(players, 2);
    const [host, other, lost] = players as [Player, Player, Player];
    lost.session.close();
    await host.until('paused', ({ matchStatus }) => matchStatus === 'paused');
    expect(host.session.continueWithoutSeat()).toBe(false);
    host.clock.skip(3_000);
    await other.until('paused', ({ match }) => match?.removal != null);
    // 30 s later on every clock.
    await told(players);
    await lab.advance(31_000);
    host.session.lock(true);
    await host.until('the choice', ({ match }) => match!.removal!.possible);
    expect(host.session.continueWithoutSeat()).toBe(true);
    await other.until('a question', ({ match }) => match!.removal!.asked);
    expect(other.now.matchStatus).toBe('paused');
    expect(other.session.continueWithoutSeat()).toBe(true);
    for (const player of [host, other])
      await player.until(
        'playing',
        ({ matchStatus }) => matchStatus === 'playing',
      );
    await play([host, other]);
    expect(results([host, other])[0]?.winners).toHaveLength(1);

    lost.open();
    expect(await lost.session.resume()).toBe(true);
    const { match } = await lost.until(
      'watching',
      (now) => now.match?.watching === true,
    );
    expect(match!.ended).toBeNull();
  });

  test('the choice appears when its time comes, without any news', async () => {
    const players = await playing(lab, 3);
    const [host, , lost] = players as [Player, Player, Player];
    lost.session.close();
    await host.until('paused', ({ matchStatus }) => matchStatus === 'paused');
    host.clock.skip(3_000);
    await told([host]);
    const { match } = await host.until(
      'no choice yet',
      ({ match }) => match!.removal !== null,
    );
    expect(match!.removal!.possible).toBe(false);
    host.clock.skip(30_000);
    expect(host.now.match!.removal).toMatchObject({
      possible: true,
      asked: false,
    });
  });

  test('a wish to go on is told again after a new connection', async () => {
    const players = await playing(lab, 4);
    await play(players, 1);
    const [host, other, third, lost] = players as Player[] &
      [Player, Player, Player, Player];
    lost.session.close();
    await host.until('paused', ({ matchStatus }) => matchStatus === 'paused');
    host.clock.skip(3_000);
    await other.until('paused', ({ match }) => match?.removal != null);
    await told(players);
    await lab.advance(31_000);
    host.session.lock(true);
    await other.until('the choice', ({ match }) => match!.removal!.possible);
    expect(other.session.continueWithoutSeat()).toBe(true);
    await third.until('a question', ({ match }) => match!.removal!.asked);
    // The room forgets the wish with the connection, and the client repeats it by itself.
    other.net.cut();
    await third.until('no question', ({ match }) => !match!.removal?.asked);
    other.clock.skip(1_000);
    await third.until(
      'a question again',
      ({ match }) => match!.removal?.asked === true,
    );
    // Two of three want it. Nobody decides for the last one.
    third.session.continueWithoutSeat();
    const { match } = await host.until(
      'a question',
      (now) => now.match!.removal?.asked === true,
    );
    expect(match!.removal!.chosen).toBe(false);
    expect(host.now.matchStatus).toBe('paused');

    // The lost seat is back before that, so the choice is over and the match goes on with four.
    lost.open();
    await lost.session.resume();
    for (const player of players)
      await player.until('playing', (now) => now.matchStatus === 'playing');
    await play(players, 2);
    expect(host.now.match!.removal).toBeNull();
  });

  test('three seats lose the host, and the next seat takes over', async () => {
    const players = await playing(lab, 3);
    await play(players, 1);
    const [host, heir, other] = players as [Player, Player, Player];
    host.session.close();
    await heir.until('paused', ({ matchStatus }) => matchStatus === 'paused');
    heir.clock.skip(8_000);
    await other.until('paused', ({ match }) => match?.removal != null);
    await told(players);
    await lab.advance(31_000);
    // Any new view brings the room's clock.
    other.net.cut();
    other.clock.skip(1_000);
    await heir.until('the choice', ({ match }) => match!.removal!.possible);
    heir.session.continueWithoutSeat();
    await other.until(
      'a question',
      ({ match }) => match?.removal?.asked === true,
    );
    other.session.continueWithoutSeat();
    for (const player of [heir, other])
      await player.until(
        'playing',
        ({ matchStatus }) => matchStatus === 'playing',
      );
    await play([heir, other]);
    expect(results([heir, other])[0]?.winners).toHaveLength(1);
  });
});

test('nothing secret reaches the console, a URL or a relay frame', async () => {
  const lines: string[] = [];
  const methods = ['log', 'info', 'warn', 'error', 'debug'] as const;
  const originals = methods.map((name) => console[name]);
  methods.forEach((name) => (console[name] = (...x) => lines.push(String(x))));
  let players: Player[];
  try {
    players = await gather(lab, 2);
    players[0]!.session.startMatch();
    await players[1]!.until('playing', (now) => now.matchStatus === 'playing');
    await play(players, 2);
  } finally {
    methods.forEach((name, index) => (console[name] = originals[index]!));
  }
  expect(lines).toEqual([]);
  const frames = players.flatMap(({ net }) => net.state.frames);
  const texts = players.flatMap(({ net }) =>
    net.state.sent.filter((item) => typeof item === 'string'),
  );
  expect(frames.length).toBeGreaterThan(4);
  const secrets: string[] = [];
  for (const { factory } of players) {
    const record = await seatStore(new Database(factory)).latest();
    secrets.push(record!.current, record!.next, record!.signingKey);
    expect(texts.join()).not.toContain(record!.current);
    expect(texts.join()).not.toContain(record!.next);
  }
  // Everything that a move or a START has in the clear, as text or as the bytes of a hex string.
  // Not shorter than five bytes: three letters turn up in random bytes by chance.
  const words = ['payload', 'PROPOSAL', '"VOTE"', '"SYNC"', 'detail', '"die"'];
  for (const frame of frames) {
    const bytes = Buffer.from(frame);
    for (const word of [...words, ...secrets, players[0]!.now.room!])
      expect(bytes.includes(word), word).toBe(false);
    for (const secret of secrets.filter((item) => /^[0-9a-f]+$/.test(item)))
      expect(bytes.includes(Buffer.from(secret, 'hex'))).toBe(false);
  }
});
