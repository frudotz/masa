import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest';
import { canonicalBytes } from '@masa/game-engine';
import type { Json } from '@masa/game-sdk';
import { Agreement, Database } from '@masa/lobby';
import type { Terms } from '@masa/lobby';
import { encodeWire, signBody, webCryptoP256 } from '@masa/protocol';
import type { Body } from '@masa/protocol';
import { startLab } from '../../../workers/signaling/test/lab';
import type { Lab } from '../../../workers/signaling/test/lab';
import { FakeRtc } from '../test/rtc';
import { gather, play, Player, playing, toy } from '../test/service';
import { STALL } from './match';
import type { Game } from './match';

let lab: Lab;
beforeAll(async () => {
  lab = await startLab();
});
afterAll(() => lab.stop());
afterEach(() => {
  vi.restoreAllMocks();
  for (const { net, name, session } of Player.all.splice(0)) {
    session.close();
    const faults = net.state.errors.filter((code) => code !== 'offline');
    expect(faults, name).toEqual([]);
  }
});

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const sent = (player: Player, type: string) =>
  player.net.state.sent.filter(
    (item) => typeof item === 'string' && item.startsWith(`{"type":"${type}"`),
  ).length;
const status =
  (wish: string) =>
  ({ matchStatus }: { matchStatus: string }) =>
    matchStatus === wish;
const away = (player: Player) => player.session['view']!.match.away;

/** The toy game with a detail of its own for each seat. */
const withDetail =
  (detail: (seat: number) => object) =>
  (game: Game): Game => {
    const die = (value: Json) => ({ die: (value as { die: Json }).die });
    return {
      ...game,
      detail: (secret, seat) => ({ ...die(secret), ...detail(seat) }),
      check: (position, entry, action, detail) =>
        game.check(position, entry, action, die(detail)),
      apply: (position, entry, action, secret) =>
        game.apply(position, entry, action, die(secret)),
    };
  };

test.each([200, 9_000])(
  'a move with %i more characters gets through the relay',
  async (length) => {
    const pad = 'x'.repeat(length / 4);
    const players = await playing(lab, 4, {
      wrap: withDetail(() => ({ pad: [pad, pad, pad, pad] })),
    });
    const [host] = players as [Player];
    expect(await host.session.act({ type: 'roll' })).toBe(true);
    for (const player of players)
      await player.until('the move', ({ match }) => match!.revision === 1);
  },
);

test('a guest without a link and its hub do not report each other for ever', async () => {
  // Three seats on the relay. One reloads and does not want the relay any more.
  const players = await playing(lab, 3);
  const [host, guest] = players as [Player, Player, Player];
  guest.session.close();
  guest.open({ relay: false });
  expect(await guest.session.resume()).toBe(true);
  await guest.until('its match', ({ match }) => match !== null);
  const all = () =>
    players.reduce(
      (sum, player) => sum + sent(player, 'missing') + sent(player, 'return'),
      0,
    );
  for (let step = 0; step < 12; step++) {
    for (const player of players) player.clock.skip(10_000);
    await pause(40);
  }
  // Three reports of the guest about its hub and three the other way, each with its answer.
  expect(all()).toBeLessThanOrEqual(12);
  await pause(200);
  const before = all();
  await pause(300);
  expect(all()).toBe(before);
  void host;
});

test('a seat that is back says so while the hub is gone', async () => {
  const players = await playing(lab, 3);
  const [host, back, other] = players as [Player, Player, Player];
  await play(players, 1);
  back.net.cut();
  await host.until('a pause', status('paused'));
  host.clock.skip(3_000);
  await vi.waitFor(() =>
    expect(away(other).map(({ seat }) => seat)).toEqual([1]),
  );
  host.session.close();
  back.clock.skip(1_000);
  await vi.waitFor(() => expect(away(other)).toEqual([]));
  other.clock.skip(8_000);
  await vi.waitFor(() =>
    expect(away(other).map(({ seat }) => seat)).toEqual([0]),
  );
  // Only the host is away now, so the two can go on without it.
  await other.until('the host', ({ match }) => match?.removal?.seat === 0);
});

/** Offers a START of the host directly, as a changed page could. */
async function offer(host: Player, terms: Terms): Promise<void> {
  const client = host.session['client']!;
  const { room, roomKey, match, you } = client.view!;
  const port = webCryptoP256(crypto.subtle, client.keys.privateKey);
  const trust = { room, roomKey, match: match.id };
  const free = { claim: () => Promise.resolve(true) };
  const agreement = await Agreement.propose(
    port,
    trust,
    client.roster!,
    you,
    terms,
    free,
  );
  const note = canonicalBytes({ offer: agreement!.offer as unknown as Json });
  host.session['transport']!.send(new Map([[1, [note]]]));
  await pause(150);
}
type StartVote = { payload: { body: { start: string } } };
/** The STARTs that guests sign from now on. */
function votes(host: Player): string[] {
  const got: string[] = [];
  const session = host.session as unknown as {
    items(from: number, items: readonly Uint8Array[]): void;
  };
  const items = session.items.bind(session);
  session.items = (from, list) => {
    for (const item of list) {
      const text = new TextDecoder().decode(item);
      if (text.includes('"START_VOTE"'))
        got.push((JSON.parse(text) as StartVote).payload.body.start);
    }
    items(from, list);
  };
  return got;
}

test('a guest signs only the terms that its player saw', async () => {
  const [host] = (await gather(lab, 2)) as [Player];
  const got = votes(host);
  await offer(host, { ...toy, settings: { laps: 9 } });
  await offer(host, { ...toy, information: 'hidden' });
  await offer(host, { ...toy, rules: 2 });
  await offer(host, { ...toy, game: 'other' });
  expect(got).toEqual([]);
  await offer(host, toy);
  await offer(host, toy);
  expect(new Set(got).size).toBe(1);
});

test('other settings need another yes', async () => {
  const [host, guest] = (await gather(lab, 2)) as [Player, Player];
  host.session.setGame({ ...toy, settings: { laps: 9 } });
  await guest.until('no longer ready', ({ seats }) => !seats[1]!.ready);
  expect(host.session.startMatch()).toBe('not-ready');
  const got = votes(host);
  await offer(host, { ...toy, settings: { laps: 9 } });
  expect(got).toEqual([]);
  guest.session.setReady(true);
  await host.until('ready', ({ seats }) => seats[1]!.ready);
  expect(host.session.startMatch()).toBeNull();
  await guest.until('a match', status('playing'));
});

test('other settings end a start that is still going on', async () => {
  const [host, guest] = (await gather(lab, 2)) as [Player, Player];
  const count = host.session['count'].bind(host.session);
  // The last vote for the old settings arrives right after the change.
  host.session['count'] = (vote) => {
    host.session.setGame({ ...toy, settings: { laps: 9 } });
    return count(vote);
  };
  expect(host.session.startMatch()).toBeNull();
  await guest.until('the change', ({ settings }) => settings !== null);
  await pause(150);
  expect(host.now.match).toBeNull();
  expect(guest.now.match).toBeNull();
});

test('no other settings once everybody has signed', async () => {
  const [host, guest] = (await gather(lab, 2)) as [Player, Player];
  const enter = host.session['enterMatch'].bind(host.session);
  const refused: unknown[] = [];
  const { startMatch, nextGame } = host.session;
  const again = startMatch.bind(host.session);
  const change = nextGame.bind(host.session);
  host.session['enterMatch'] = (certificate) => {
    // The guest gets the certificate now, while the owner still checks and stores it.
    if (certificate)
      refused.push(again(), change({ ...toy, settings: { laps: 9 } }));
    return enter(certificate);
  };
  expect(host.session.startMatch()).toBeNull();
  for (const player of [host, guest])
    await player.until('a match', status('playing'));
  expect(refused).toEqual(['match-running', 'match-running']);
  expect(guest.now.settings).toEqual(host.now.settings);
});

test('an owner that reloads in the lobby hears again who is ready', async () => {
  const [host, guest] = (await gather(lab, 2)) as [Player, Player];
  host.session.close();
  host.open();
  expect(await host.session.resume()).toBe(true);
  await host.until('linked', ({ seats }) => !!seats[1]?.connected);
  // The yes of the guest comes while this page has no table yet.
  await pause(150);
  host.session.setGame(toy);
  await host.until('ready', ({ seats }) => seats[1]!.ready);
  expect(guest.now.seats[1]!.ready).toBe(true);
  expect(host.session.startMatch()).toBeNull();
  await guest.until('a match', status('playing'));
});

test('an owner that could not open the match gets it from a guest', async () => {
  const [host, guest] = (await gather(lab, 2)) as [Player, Player];
  const enter = host.session['enterMatch'].bind(host.session);
  let failures = 0;
  host.session['enterMatch'] = async (certificate) => {
    if (certificate && failures++ === 0) throw new Error('Disk full');
    return enter(certificate);
  };
  expect(host.session.startMatch()).toBeNull();
  for (const player of [host, guest])
    await player.until('a match', status('playing'));
  expect(failures).toBeGreaterThan(1);
  await play([host, guest], 2);
});

test('a broken certificate does not open the settings again', async () => {
  const [host] = (await gather(lab, 2)) as [Player];
  host.session['isCertified'] = true;
  host.session['open'](new Uint8Array([1]));
  await pause(50);
  expect(host.session.nextGame({ ...toy, settings: { laps: 9 } })).toBe(
    'match-running',
  );
});

test('other settings while the last signature is checked end the start', async () => {
  const [host, guest] = (await gather(lab, 2)) as [Player, Player];
  const propose = host.session['propose'].bind(host.session);
  host.session['propose'] = () => {
    propose();
    void host.session['next'](async () => {
      const agreement = host.session['agreement']!;
      const add = agreement.add.bind(agreement);
      agreement.add = async (vote) => {
        const certificate = await add(vote);
        if (certificate)
          expect(
            host.session.nextGame({ ...toy, settings: { laps: 9 } }),
          ).toBeNull();
        return certificate;
      };
    });
  };
  expect(host.session.startMatch()).toBeNull();
  await guest.until('the change', ({ settings }) => settings !== null);
  await pause(150);
  expect([host.now.match, guest.now.match]).toEqual([null, null]);
});

test('a start that did not finish leaves the way free for other settings', async () => {
  const players = await gather(lab, 3);
  const [host, first, second] = players as [Player, Player, Player];
  // The last guest does not answer, so nobody gets a START. The first one has signed.
  const real = second.session['vote'];
  second.session['vote'] = () => Promise.resolve();
  expect(host.session.startMatch()).toBeNull();
  await pause(150);
  host.clock.skip(75_000);
  second.session['vote'] = real;
  host.session.setGame({ ...toy, settings: { laps: 9 } });
  for (const guest of [first, second]) {
    await guest.until(
      'the change',
      ({ settings, seats }) => settings !== null && !seats[1]!.ready,
    );
    guest.session.setReady(true);
  }
  await host.until('all ready', ({ seats }) => seats.every((s) => s.ready));
  expect(host.session.startMatch()).toBeNull();
  for (const player of players)
    await player.until('a match', status('playing'));
});

test('a rematch works after the host reloaded', async () => {
  const players = await playing(lab, 2);
  const [host, guest] = players as [Player, Player];
  await play(players, 1);
  host.session.close();
  host.open();
  expect(await host.session.resume()).toBe(true);
  for (const player of players)
    await player.until('playing', status('playing'));
  await play(players);
  const { start } = host.now.match!;
  expect(host.session.nextGame(toy)).toBeNull();
  await guest.until(
    'the table again',
    ({ match, gameId }) => match === null && gameId === 'toy',
  );
  guest.session.setReady(true);
  await host.until('ready', ({ seats }) => seats[1]!.ready);
  expect(host.session.startMatch()).toBeNull();
  for (const player of players)
    await player.until(
      'a new match',
      ({ match }) => match !== null && match.start !== start,
    );
});

test('a guest without the START gets it from a hub that is still loading', async () => {
  const players = await playing(lab, 2);
  const [host, guest] = players as [Player, Player];
  host.session.close();
  guest.session.close();
  const database = new Database(guest.factory);
  await database.transact(['matches'], 'readwrite', (transaction) => {
    transaction.objectStore('matches').clear();
    return () => undefined;
  });
  await database.close();
  host.open();
  const { transact } = Database.prototype;
  vi.spyOn(Database.prototype, 'transact').mockImplementation(async function (
    this: Database,
    stores,
    mode,
    work,
  ) {
    const isHost = this['factory'] === host.factory;
    if (isHost && stores.includes('log')) await pause(250);
    return transact.call(this, stores, mode, work);
  } as typeof transact);
  guest.open();
  expect(await host.session.resume()).toBe(true);
  expect(await guest.session.resume()).toBe(true);
  await guest.until('the match', status('playing'));
});

test('a guest asks again if the START got lost', async () => {
  const players = await gather(lab, 2);
  const [host, guest] = players as [Player, Player];
  const real = guest.session['open'];
  guest.session['open'] = () => {};
  expect(host.session.startMatch()).toBeNull();
  await host.until('a match', ({ match }) => match !== null);
  await vi.waitFor(() =>
    expect(guest.session['view']!.match.start).not.toBeNull(),
  );
  guest.session['open'] = real;
  await pause(50);
  expect(guest.now.match).toBeNull();
  guest.clock.skip(STALL.ms);
  await guest.until('the match', status('playing'));
});

test('a choice to go on ends with the absence it was made for', async () => {
  const players = await playing(lab, 3);
  const [host, guest, lost] = players as [Player, Player, Player];
  await play(players, 1);
  lost.session.close();
  await host.until('a pause', status('paused'));
  host.clock.skip(3_000);
  await guest.until('a loss', ({ match }) => match?.removal?.seat === 2);
  await vi.waitFor(() => expect(away(guest)).toHaveLength(1));
  await lab.advance(31_000);
  host.session.lock(true);
  await guest.until('the choice', ({ match }) => match!.removal!.possible);
  expect(guest.session.continueWithoutSeat()).toBe(true);
  expect(guest.now.match!.removal!.chosen).toBe(true);
  guest.net.cut();
  // While this guest hears nothing, the lost seat returns and is lost again.
  lost.open();
  expect(await lost.session.resume()).toBe(true);
  await vi.waitFor(() =>
    expect(away(host).some(({ seat }) => seat === 2)).toBe(false),
  );
  lost.session.close();
  await vi.waitFor(() => {
    host.clock.skip(3_000);
    expect(away(host).some(({ seat }) => seat === 2)).toBe(true);
  });
  const removes = sent(guest, 'remove');
  guest.clock.skip(1_000);
  await guest.until('the room', ({ service }) => service?.state === 'open');
  await pause(200);
  expect(sent(guest, 'remove')).toBe(removes);
  expect(guest.now.match?.removal?.chosen ?? false).toBe(false);
});

test('a stale roster cannot identify a replacement connection as a player', async () => {
  const [host] = await playing(lab, 2);
  const session = host!.session;
  const match = session['match']!;
  const view = session['view']!;
  expect(session['isPlayer'](match, 1)).toBe(true);
  session['client']!.view = {
    ...view,
    seats: view.seats.map((member) =>
      member.seat === 1
        ? { ...member, connection: member.connection + 1 }
        : member,
    ),
  };
  expect(session['isPlayer'](match, 1)).toBe(false);
  session['client']!.view = view;
});

test('a visitor who came after START gets no byte of the match', async () => {
  const rtc = new FakeRtc();
  const viewers = new Set<number>();
  const wrap = withDetail((seat) => {
    viewers.add(seat);
    return { card: 'card-of-seat-' + seat };
  });
  const players = await playing(lab, 2, { rtc: rtc.port, wrap });
  const [host] = players as [Player];
  await play(players, 1);
  const before = rtc.peers.length;
  const visitor = new Player(lab, 'Visitor', { rtc: rtc.port, wrap });
  await visitor.session.joinByInvite({
    roomId: host.now.room!,
    secret: host.now.invite!.secret,
    playerName: 'Visitor',
  });
  await vi.waitFor(() =>
    expect(host.session['transport']!.path(2)).toBe('direct'),
  );
  const texts = () =>
    rtc.peers
      .slice(before)
      .flatMap(({ channel }) => channel.sent)
      .map((bytes) => new TextDecoder().decode(bytes));
  await play(players, 2);
  // It asks like a player who lost the START, and then like one who lost all rows.
  visitor.session['transport']!.send(
    new Map([[0, [canonicalBytes({ hello: 1 })]]]),
  );
  host.clock.skip(STALL.ms);
  await pause(100);
  expect(viewers).toEqual(new Set([0, 1]));
  const all = texts().join('\n');
  for (const word of ['PROPOSAL', 'CERTIFICATE', 'SYNC', 'card-of', 'detail'])
    expect(all).not.toContain(word);
  // The probe sees what goes to a player, so it would have seen a leak.
  const played = rtc.peers
    .slice(0, before)
    .flatMap(({ channel }) => channel.sent)
    .map((bytes) => new TextDecoder().decode(bytes))
    .join('\n');
  expect(played).toContain('card-of-seat-1');
  expect(played).toContain('PROPOSAL');
});

test.each(['rate', 'quiet'] as const)(
  'the START goes to the room again after it was refused: %s',
  async (how) => {
    const [host, guest] = (await gather(lab, 2)) as [Player, Player];
    const client = host.session['client']!;
    const send = client.sendWire.bind(client);
    // The room does not store it.
    client.sendWire = () => true;
    expect(host.session.startMatch()).toBeNull();
    await guest.until('a match', status('playing'));
    await pause(50);
    expect(host.session['view']!.match.start).toBeNull();
    client.sendWire = send;
    if (how === 'rate') {
      const failure = { type: 'error', code: 'rate' } as const;
      host.session['hear']({ type: 'failure', failure });
      host.clock.skip(119_000);
      await pause(50);
      expect(host.session['view']!.match.start).toBeNull();
      host.clock.skip(120_000);
    } else {
      const open = client.status;
      client.status = { state: 'quiet', reason: 'quota', resetAt: 0 };
      host.session['hear']({ type: 'status' });
      client.status = open;
      host.session['hear']({ type: 'status' });
    }
    await vi.waitFor(() =>
      expect(host.session['view']!.match.start).toBe(host.now.match!.start),
    );
  },
);

test('a START that nobody agrees to in time is told, and can be tried again', async () => {
  const notices: string[] = [];
  const onNotice = (notice: string) => notices.push(notice);
  const [host, guest] = (await gather(lab, 2, { onNotice })) as [
    Player,
    Player,
  ];
  // The guest does not answer.
  const vote = guest.session['vote'].bind(guest.session);
  guest.session['vote'] = async () => undefined;
  expect(host.session.startMatch()).toBeNull();
  await pause(50);
  expect(host.now.starting).toBe(true);
  // They play over the relay, where the guest's answer can be held back for a minute.
  host.clock.skip(15_000);
  expect(notices).toEqual([]);
  expect(host.now.starting).toBe(true);
  host.clock.skip(75_000);
  expect(notices).toEqual(['start-timeout']);
  expect(host.now.starting).toBe(false);

  guest.session['vote'] = vote;
  expect(host.session.startMatch()).toBeNull();
  await guest.until('a match', status('playing'));
  host.clock.skip(75_000);
  expect(notices).toEqual(['start-timeout']);
});

test('a change that the room refuses as too many is told', async () => {
  const notices: string[] = [];
  const onNotice = (notice: string) => notices.push(notice);
  const [host] = (await gather(lab, 2, { onNotice })) as [Player];
  const failure = { type: 'error', code: 'rate' } as const;
  host.session['hear']({ type: 'failure', failure });
  expect(notices).toEqual(['rate']);
});

test('a player who leaves frees the seat, and the other one hears it at once', async () => {
  const [host, guest] = (await playing(lab, 2)) as [Player, Player];
  await play([host, guest], 1);
  const left = guest.session.leaveRoom();
  // The page of the player does not wait for the room.
  expect(guest.now).toMatchObject({ matchStatus: 'idle', room: null });
  await left;
  // No clock was moved, so this is not the limit of an absence.
  await host.until('the end', status('finished'));
  expect(host.now.match!.ended).toBe('left');
  expect(host.now.seats.map(({ seat }) => seat)).toEqual([0]);
  expect(await guest.open().resume()).toBe(false);
});

/** What a changed page of a guest could send. */
const attack = (guest: Player, items: readonly Uint8Array[]) =>
  guest.session['transport']!.send(new Map([[0, items as never]]));
const syncOf = (player: Player) =>
  encodeWire({
    kind: 'SYNC',
    room: player.now.room!,
    start: player.now.match!.start as never,
    epoch: 1,
    tip: { revision: 0, hash: player.now.match!.start as never },
  });

test('a guest that asks for the log all the time does not slow the others', async () => {
  const pad = 'x'.repeat(1_000);
  const wrap = withDetail(() => ({ pad: [pad, pad] }));
  const players = await playing(lab, 3, { wrap });
  const [host, guest] = players as [Player, Player];
  await play(players, 6);
  const before = host.net.state.frames.length;
  for (let step = 1; step <= 90; step++) {
    attack(guest, [syncOf(host)]);
    await pause(4);
    if (step % 30 === 0) await lab.advance(60_000);
    for (const { clock } of players) clock.skip(2_000);
    // A move goes through without waiting for the next minute.
    if (step % 30 === 15) await play(players, 1);
  }
  await pause(50);
  expect(host.net.state.frames.length - before).toBeLessThan(3 * 60);
  expect(host.session['client']!['backlog']).toEqual([]);
  await play(players, 1);
});

test('refused moves do not use up what the host may send', async () => {
  const players = await playing(lab, 3);
  const [host, , guest] = players as [Player, Player, Player];
  const port = webCryptoP256(
    crypto.subtle,
    guest.session['client']!.keys.privateKey,
  );
  const { start } = host.now.match!;
  const move = encodeWire(
    await signBody(port, {
      kind: 'ACTION',
      room: host.now.room!,
      start,
      epoch: 1,
      revision: 1,
      previous: start,
      seat: 2,
      actionId: 1,
      payload: { type: 'roll' },
    } as Body<'ACTION'>),
  );
  const before = host.net.state.frames.length;
  for (let times = 0; times < 70; times++) {
    attack(guest, [move, move]);
    await pause(3);
  }
  await pause(100);
  expect(host.net.state.frames.length - before).toBeLessThanOrEqual(4);
  await play(players, 3);
});

test('a seat that never answers is shown, and the owner can remove it', async () => {
  const players = await playing(lab, 2);
  const [host, guest] = players as [Player, Player];
  await play(players, 2);
  // The link stands, but the page does nothing any more.
  guest.session.match!.items = () => Promise.resolve();
  expect(await host.session.act({ type: 'roll' })).toBe(true);
  expect(host.now.match!.stalled).toBeNull();
  // Each question arms the timer of the next one, however long that takes here.
  await vi.waitFor(
    () => {
      host.clock.skip(STALL.ms * 2 ** STALL.tries);
      expect(host.now.match!.stalled).not.toBeNull();
    },
    { timeout: 10_000 },
  );
  expect(host.now.match!.stalled!.seats).toEqual([1]);
  expect(host.now.matchStatus).toBe('playing');
  host.session.removeSeat(1);
  await host.until('the end', status('finished'));
  expect(host.now.match!.stalled).toBeNull();
});

test('who gets the number of a player who left learns nothing of the match', async () => {
  const rtc = new FakeRtc();
  const wrap = withDetail((seat) => ({ card: 'card-of-seat-' + seat }));
  const extra = { rtc: rtc.port, wrap };
  const players = await gather(lab, 3, extra);
  const [host, , lost] = players as [Player, Player, Player];
  // The room does not get the START, so it still gives free seats away.
  host.session['client']!.sendWire = () => true;
  expect(host.session.startMatch()).toBeNull();
  for (const player of players)
    await player.until('a match', status('playing'));
  await play(players, 3);
  await lost.session.leaveRoom();
  await host.until('two seats', ({ seats }) => seats.length === 2);
  const before = rtc.peers.length;
  const visitor = new Player(lab, 'Visitor', extra);
  await visitor.session.joinByInvite({
    roomId: host.now.room!,
    secret: host.now.invite!.secret,
    playerName: 'Visitor',
  });
  await vi.waitFor(() =>
    expect(host.session['transport']!.path(2)).toBe('direct'),
  );
  attack(visitor, [canonicalBytes({ hello: 1 }), syncOf(host)]);
  await pause(100);
  host.clock.skip(STALL.ms);
  await pause(100);
  const all = rtc.peers
    .slice(before)
    .flatMap(({ channel }) => channel.sent)
    .map((bytes) => new TextDecoder().decode(bytes));
  const fromHost = all.filter((text) => !text.includes('"hello"')).join('\n');
  for (const word of ['PROPOSAL', 'CERTIFICATE', 'card-of', 'detail'])
    expect(fromHost).not.toContain(word);
});

test('a table that cannot be written down again is no table', async () => {
  const [host, guest] = (await gather(lab, 2)) as [Player, Player];
  const from = host.session['view']!.you;
  const table = JSON.stringify({ ...toy, ready: [] });
  const deep = '['.repeat(20_000) + ']'.repeat(20_000);
  for (const ready of [true, false]) {
    guest.session.setReady(ready);
    for (const settings of ['1.5', deep]) {
      const text = `{"table":${table.replace('null', settings)}}`;
      guest.session['items'](from, [new TextEncoder().encode(text)]);
      expect(guest.now.settings).toBeNull();
    }
  }
  // The page still shows what happens next.
  guest.session.setReady(true);
  await host.until('the yes', ({ seats }) => seats[1]!.ready);
  expect(guest.now.seats[1]!.ready).toBe(true);
});

test('a seat that floods a direct link neither fills the memory nor stops the match', async () => {
  const rtc = new FakeRtc();
  const players = await playing(lab, 3, { rtc: rtc.port });
  const [host] = players as [Player, Player, Player];
  await play(players, 2);
  const { session } = host;
  const work = vi.spyOn(session.match!, 'items');
  const junk = Array.from({ length: 5_000 }, () => new Uint8Array([120]));
  for (let i = 0; i < 1_000; i++) session['items'](2, junk);
  expect(work.mock.calls.length).toBeLessThan(10);
  // Another seat has room of its own, and the first one gets through again afterwards.
  await play(players);
  for (const { now } of players) expect(now.match!.result).not.toBeNull();
  expect(session['waiting'].size).toBe(0);
});

test('a seat that floods the lobby does not fill the memory', async () => {
  const [host, guest] = (await gather(lab, 2)) as [Player, Player];
  const { session } = guest;
  const votes = vi.spyOn(
    session as unknown as { vote(): Promise<unknown> },
    'vote',
  );
  const offer = canonicalBytes({ offer: { pad: 'x'.repeat(4_000) } });
  for (let i = 0; i < 1_000; i++)
    session['items'](0, Array<typeof offer>(4).fill(offer));
  expect(votes.mock.calls.length).toBeLessThan(2_000);
  await pause(50);
  expect(session['waiting'].size).toBe(0);
  expect(host.session.startMatch()).toBeNull();
  await guest.until('the match', status('playing'));
});
