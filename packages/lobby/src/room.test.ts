import { describe, expect, test } from 'vitest';
import { RoomClient } from './index';
import { FakeRoom, ROOM, settle, until } from '../test/room';

const error = (body: object) => ({ type: 'error', ...body });

describe('entering', () => {
  test('credentials are stored and never part of an address', async () => {
    const room = await FakeRoom.open();
    const client = await room.joined();
    const record = (await room.seats.get(ROOM))!;
    expect(room.socket.url).toBe('wss://room.test/v1/socket');
    expect(room.socket.protocols).toEqual(['masa.v1', ROOM + '.TICKET']);
    expect(record.keys.privateKey.extractable).toBe(false);
    expect(record.roomKey).toBe(client.view!.roomKey);
    // Only a hash of the token leaves the browser.
    expect(JSON.stringify(room.calls)).not.toContain(record.current);
    expect(JSON.parse(room.socket.sent[0] as string)).toMatchObject({
      type: 'register',
      signingKey: record.signingKey,
    });
    expect(room.socket.sent).toHaveLength(1);
  });

  test('the same link again after a lost answer asks for the same seat', async () => {
    const room = await FakeRoom.open();
    room.reply = () => 'lost';
    await expect(room.join()).rejects.toMatchObject({ code: 'unreachable' });
    room.reply = () => ({ status: 429, body: { error: 'rate' } });
    await expect(room.join()).rejects.toMatchObject({ code: 'rate' });
    expect(await room.seats.get(ROOM)).not.toBeNull();
    // The seat may be there or not. First as its holder, then with the link and the same token.
    const forgotten = { status: 403, body: { error: 'refused' } };
    const ok = { status: 200, body: { room: ROOM, seat: 1, ticket: 'T' } };
    room.reply = (path) => (path === '/v1/resume' ? forgotten : ok);
    await room.welcome(await room.join());
    const joins = room.calls.filter(({ path }) => path === '/v1/join');
    expect(joins).toHaveLength(2);
    expect(joins[0]!.body['resume']).toBe(joins[1]!.body['resume']);
  });

  test('a link after a lost resume takes the same seat again', async () => {
    const room = await FakeRoom.open();
    const client = await room.joined();
    room.reply = () => 'lost';
    room.socket.end(1006);
    await until(() => client.status.state === 'waiting');
    room.clock.advance(700);
    await until(() => room.calls.length === 2);
    // The room has the next token now, and this browser does not know it. The page is gone.
    client.close();
    const joins = () => room.calls.filter(({ path }) => path === '/v1/join');
    const before = joins().length;
    await expect(room.join()).rejects.toMatchObject({ code: 'unreachable' });
    expect(joins()).toHaveLength(before);
    room.reply = () => ({
      status: 200,
      body: { room: ROOM, seat: 1, ticket: 'TICKET2' },
    });
    const again = await room.join();
    await room.welcome(again);
    expect(joins()).toHaveLength(before);
    expect(again.signingKey).toBe(client.signingKey);
    const [, lost, ...repeats] = room.calls.map(({ body }) => body);
    for (const repeat of repeats) expect(repeat).toEqual(lost);
  });

  describe('with a code', () => {
    const byCode = (room: FakeRoom) =>
      RoomClient.join(room.deps, { code: 'CODE' }, 'Ada', room.listen);
    /** The room knows the code, and the stored seat only if `known`. */
    const answer = (room: FakeRoom, known: boolean) => {
      room.reply = (path) =>
        path === '/v1/resume' && !known
          ? { status: 403, body: { error: 'refused' } }
          : { status: 200, body: { room: ROOM, seat: 1, ticket: path } };
    };
    const member = async () => {
      const room = await FakeRoom.open();
      (await room.joined()).close();
      return { room, record: (await room.seats.get(ROOM))! };
    };

    test('a member gets the own seat back', async () => {
      const { room, record } = await member();
      answer(room, true);
      const client = await byCode(room);
      await room.welcome(client);
      expect(client.signingKey).toBe(record.signingKey);
      expect(room.socket.protocols[1]).toBe(ROOM + './v1/resume');
      const saved = await room.seats.get(ROOM);
      expect(saved).toMatchObject({ current: record.next });
    });

    test.each([
      ['a refusal', 4003],
      ['no answer', 4004],
    ])('%s costs a member nothing', async (_, code) => {
      const { room, record } = await member();
      answer(room, false);
      const client = await byCode(room);
      await until(() => room.sockets.length === 2);
      room.socket.receive({ type: 'knock', until: room.clock.now() + 60_000 });
      await until(() => client.knockUntil !== null);
      expect(await room.seats.get(ROOM)).toEqual(record);
      room.socket.end(code);
      await until(() => client.status.state === 'stopped');
      await settle();
      expect(await room.seats.get(ROOM)).toEqual(record);
    });

    test('a full table lets a member back in with the code, and nobody else', async () => {
      const room = await FakeRoom.open();
      answer(room, false);
      const first = await byCode(room);
      await room.welcome(first);
      first.close();
      const full = (seat: boolean) => {
        room.reply = (path) =>
          path === '/v1/resume' && seat
            ? { status: 200, body: { room: ROOM, seat: 1, ticket: path } }
            : { status: 403, body: { error: 'refused' } };
      };
      full(true);
      const back = await byCode(room);
      await room.welcome(back);
      expect(back.signingKey).toBe(first.signingKey);
      back.close();
      const calls = room.calls.length;
      await expect(
        RoomClient.join(room.deps, { code: 'OTHER' }, 'Ada', room.listen),
      ).rejects.toMatchObject({ code: 'refused' });
      expect(room.calls).toHaveLength(calls + 1);
      full(false);
      await expect(byCode(room)).rejects.toMatchObject({ code: 'refused' });
    });

    test('a room that cannot answer now costs a member nothing', async () => {
      const { room, record } = await member();
      room.reply = (path) =>
        path === '/v1/resume'
          ? 'lost'
          : { status: 200, body: { room: ROOM, ticket: 'T' } };
      await expect(byCode(room)).rejects.toMatchObject({ code: 'unreachable' });
      expect(await room.seats.get(ROOM)).toEqual(record);
      expect(room.sockets).toHaveLength(1);
    });

    test('a new seat replaces the old one once the owner says yes', async () => {
      const { room, record } = await member();
      answer(room, false);
      const client = await byCode(room);
      await until(() => room.sockets.length === 2);
      await room.welcome(client);
      const saved = (await room.seats.get(ROOM))!;
      expect(saved.signingKey).toBe(client.signingKey);
      expect(saved.signingKey).not.toBe(record.signingKey);
      expect(saved.roomKey).toBe(room.view().roomKey);
    });
  });

  test('an old link does not cost a member the seat', async () => {
    const room = await FakeRoom.open();
    (await room.joined()).close();
    const record = await room.seats.get(ROOM);
    room.reply = () => ({ status: 403, body: { error: 'refused' } });
    await expect(room.join()).rejects.toMatchObject({ code: 'refused' });
    expect(await room.seats.get(ROOM)).toEqual(record);
    room.reply = () => ({
      status: 200,
      body: { room: ROOM, seat: 1, ticket: 'TICKET2' },
    });
    const client = await RoomClient.resume(room.deps, ROOM, room.listen);
    await room.welcome(client!);
  });

  test('a visitor who is refused keeps nothing', async () => {
    const room = await FakeRoom.open();
    room.reply = () => ({ status: 403, body: { error: 'refused' } });
    await expect(room.join()).rejects.toMatchObject({ code: 'refused' });
    expect(await room.seats.get(ROOM)).toBeNull();
  });

  test('a late leave cannot forget a newly resumed seat', async () => {
    const room = await FakeRoom.open();
    const old = await room.joined();
    room.socket.answers = false;
    const leaving = old.leave();
    const fresh = await room.join();
    await room.welcome(fresh);
    const saved = await room.seats.get(ROOM);
    room.clock.advance(2_000);
    await leaving;
    expect(await room.seats.get(ROOM)).toEqual(saved);
    fresh.close();
    expect(
      await RoomClient.resume(room.deps, ROOM, room.listen),
    ).not.toBeNull();
  });

  test('a departed seat invalidates the roster even when its number and connection are reused', async () => {
    const room = await FakeRoom.open();
    const client = await room.joined();
    const other = await FakeRoom.open();
    room.socket.wire(
      await room.roster([other.view().roomKey, client.signingKey]),
    );
    await until(() => client.roster !== null);
    room.socket.receive(room.view({ seats: [room.view().seats[0]!] }));
    await until(() => client.view?.seats.length === 1);
    expect(client.roster).toBeNull();
    room.socket.receive(room.view());
    await until(() => client.view?.seats.length === 2);
    expect(client.roster).toBeNull();
  });

  test('a roster that comes before its view stays', async () => {
    const room = await FakeRoom.open();
    const client = await room.joined();
    const other = await FakeRoom.open();
    room.socket.wire(
      await room.roster([other.view().roomKey, client.signingKey]),
    );
    await until(() => client.roster !== null);
    const { roster } = client;
    const [first, second] = room.view().seats;
    const connection = second!.connection + 1;
    room.socket.receive(
      room.view({ seats: [first!, { ...second!, connection }] }),
    );
    await until(() => client.view?.seats[1]?.connection === connection);
    expect(client.roster).toBe(roster);
  });

  test('a refused knock clears its deadline', async () => {
    const room = await FakeRoom.open();
    const client = await RoomClient.join(
      room.deps,
      { code: 'CODE' },
      'Ada',
      room.listen,
    );
    await until(() => room.sockets.length === 1);
    room.socket.receive({ type: 'knock', until: room.clock.now() + 60_000 });
    await until(() => client.knockUntil !== null);
    room.socket.receive({ type: 'error', code: 'refused' });
    await until(() => client.status.state === 'stopped');
    expect(client.status.state).toBe('stopped');
    expect(client.knockUntil).toBeNull();
  });

  test('two tabs with the same link get one seat', async () => {
    const room = await FakeRoom.open();
    const clients = await Promise.all([room.join(), room.join()]);
    const [one, two] = room.calls.map(({ body }) => body['resume']);
    expect(one).toBe(two);
    expect(clients[0].signingKey).toBe(clients[1].signingKey);
  });

  test.each([
    [503, { error: 'quota', reason: 'daily', resetAt: 9 }, 'quota', 9],
    [503, { error: 'quota', reason: 'room', resetAt: 9 }, 'used-up', 9],
    [503, { error: 'quota', reason: 'seat', resetAt: 9 }, 'used-up', 9],
    [503, { error: 'unavailable' }, 'unavailable', null],
    // The platform's own limit has no JSON and lasts until midnight UTC.
    [429, null, 'quota', 86_400_000],
    [502, null, 'unavailable', null],
  ])('%i %j is %s', async (status, body, code, resetAt) => {
    const room = await FakeRoom.open();
    room.reply = () => ({ status, body });
    await expect(room.join()).rejects.toMatchObject({ code, resetAt });
    expect(await room.seats.get(ROOM)).toBeNull();
  });

  test('a browser that cannot store asks for no seat', async () => {
    const room = await FakeRoom.open();
    room.seats.put = () =>
      Promise.reject(new DOMException('Full', 'QuotaExceededError'));
    await expect(room.join()).rejects.toMatchObject({ code: 'storage' });
    expect(room.calls).toEqual([]);
  });
});

describe('the connection', () => {
  test('waits longer after each failure and then stops', async () => {
    const room = await FakeRoom.open();
    const client = await room.joined();
    room.reply = () => 'lost';
    room.socket.end(1006);
    const pauses: number[] = [];
    for (;;) {
      await until(() => ['waiting', 'stopped'].includes(client.status.state));
      if (client.status.state === 'stopped') break;
      const calls = room.calls.length;
      const start = room.clock.now();
      while (client.status.state === 'waiting') room.clock.advance(100);
      pauses.push(room.clock.now() - start);
      await until(() => room.calls.length > calls);
    }
    const { length: calls } = room.calls;
    expect(client.status).toMatchObject({ reason: 'unreachable' });
    expect(pauses).toHaveLength(10);
    expect(pauses[9]!).toBeGreaterThan(60_000);
    // Nothing more happens by itself.
    room.clock.advance(10 * 3_600_000);
    await settle();
    expect(room.calls).toHaveLength(calls);

    room.reply = () => ({
      status: 200,
      body: { room: ROOM, seat: 1, ticket: 'TICKET2' },
    });
    client.retry();
    await room.welcome(client);
    expect(client.status).toEqual({ state: 'open' });
  });

  test('a resume whose answer is lost is repeated with the same tokens', async () => {
    const room = await FakeRoom.open();
    const client = await room.joined();
    const answers = ['lost', 'ok', 'ok'];
    room.reply = () =>
      answers.shift() === 'lost'
        ? 'lost'
        : { status: 200, body: { room: ROOM, seat: 1, ticket: 'T' } };
    room.socket.end(1006);
    await until(() => client.status.state === 'waiting');
    room.clock.advance(700);
    await until(() => room.calls.length === 2);
    await until(() => client.status.state === 'waiting');
    room.clock.advance(1_300);
    await room.welcome(client);
    room.socket.end(1006);
    await until(() => client.status.state === 'waiting');
    room.clock.advance(3_000);
    await room.welcome(client);
    const [, lost, again, later] = room.calls.map(({ body }) => body);
    expect(again).toEqual(lost);
    expect(later!['current']).not.toBe(again!['current']);
  });

  test.each([
    [1000, 'left', false],
    [4001, 'replaced', true],
    [4003, 'removed', false],
    [4004, 'expired', false],
  ])('close code %i ends it as %s', async (code, reason, kept) => {
    const room = await FakeRoom.open();
    const client = await room.joined();
    room.socket.end(code);
    await until(() => client.status.state === 'stopped');
    await settle();
    room.clock.advance(3_600_000);
    await settle();
    expect(client.status).toMatchObject({ reason });
    expect(room.calls).toHaveLength(1);
    expect((await room.seats.get(ROOM)) !== null).toBe(kept);
  });

  test('close code 4008 waits at least a minute', async () => {
    const room = await FakeRoom.open();
    const client = await room.joined();
    room.socket.end(4008);
    await until(() => client.status.state === 'waiting');
    room.clock.advance(59_000);
    await settle();
    expect(room.calls).toHaveLength(1);
    room.clock.advance(1_000);
    await until(() => room.calls.length === 2);
  });

  test('a page that needs no room waits until it is woken', async () => {
    const room = await FakeRoom.open();
    let mayConnect = true;
    const deps = { ...room.deps, mayConnect: () => mayConnect };
    const invite = { room: ROOM, secret: 'SECRET' };
    const client = await RoomClient.join(deps, invite, 'Ada', room.listen);
    await room.welcome(client);
    mayConnect = false;
    room.socket.end(1006);
    await until(() => client.status.state === 'waiting');
    room.clock.advance(3_600_000);
    client.wake();
    await settle();
    expect(room.calls).toHaveLength(1);
    mayConnect = true;
    client.wake();
    client.wake();
    await room.welcome(client);
    client.wake();
    await settle();
    expect(room.calls).toHaveLength(2);
  });

  test('messages are paced below the limit of the service', async () => {
    const room = await FakeRoom.open();
    const client = await room.joined();
    for (let count = 0; count < 140; count++) client.send({ type: 'return' });
    expect(room.socket.sent).toHaveLength(120);
    room.clock.advance(60_000);
    expect(room.socket.sent).toHaveLength(141);
  });
});

describe('one bad moment', () => {
  test('a closing socket accepts neither idle frames nor a goodbye', async () => {
    const room = await FakeRoom.open();
    const client = await room.joined();
    room.socket.readyState = 2;
    expect([
      client.sendIdle(new Uint8Array(1)),
      client.send({ type: 'leave' }),
    ]).toEqual([false, false]);
    expect(room.socket.types).toEqual(['register']);
  });

  test('leaving does not wait for its turn', async () => {
    const room = await FakeRoom.open();
    const client = await room.joined();
    for (let count = 0; count < 140; count++) client.send({ type: 'return' });
    await client.leave();
    expect(room.socket.types.at(-1)).toBe('leave');
  });

  test('leaving waits for the room, but not for ever', async () => {
    const room = await FakeRoom.open();
    const client = await room.joined();
    const { socket } = room;
    socket.answers = false;
    let done = false;
    void client.leave().then(() => (done = true));
    await settle();
    expect(socket.types.at(-1)).toBe('leave');
    expect([done, socket.readyState]).toEqual([false, 1]);
    room.clock.advance(2_000);
    await until(() => done);
    expect(socket.readyState).toBe(3);
    expect(client.status).toMatchObject({ reason: 'left' });
    expect(await room.seats.get(ROOM)).toBeNull();
  });

  test('leaving while the connection is being made still tells the room', async () => {
    const room = await FakeRoom.open();
    const client = await room.join();
    const left = client.leave();
    await room.welcomeOnly();
    await left;
    expect(room.socket.types).toEqual(['leave']);
  });

  test('a message that cannot be handled does not stop the next one', async () => {
    const room = await FakeRoom.open();
    let views = 0;
    const invite = { room: ROOM, secret: 'SECRET' };
    const client = await RoomClient.join(room.deps, invite, 'Ada', (event) => {
      if (event.type === 'view' && ++views === 2) throw new Error('No');
    });
    await room.welcome(client);
    room.socket.receive(room.view());
    room.socket.receive(room.view({ locked: true }));
    await until(() => client.view?.locked === true);
    expect(views).toBe(3);
  });

  test('the key of the room never brings back old tokens', async () => {
    const room = await FakeRoom.open();
    const client = await room.join();
    const record = (await room.seats.get(ROOM))!;
    // Another tab has resumed meanwhile.
    const tokens = { current: record.next, next: 'NEW' };
    await room.seats.put({ ...record, ...tokens });
    await room.welcome(client);
    const saved = await room.seats.get(ROOM);
    expect(saved).toMatchObject({ ...tokens, roomKey: room.view().roomKey });
  });
});

describe('quota', () => {
  test('silences only its lane until the time the room gave', async () => {
    const room = await FakeRoom.open();
    const client = await room.joined();
    const resetAt = room.clock.now() + FakeRoom.AHEAD + 60_000;
    // Frames that still wait for their turn must not follow either.
    for (let count = 0; count < 130; count++)
      client.send(new Uint8Array([count]));
    room.socket.receive(
      error({ code: 'quota', lane: 'relay', reason: 'daily', resetAt }),
    );
    await until(() => room.events.some(({ type }) => type === 'failure'));
    const { length } = room.socket.sent;
    expect(client.send(new Uint8Array(1))).toBe(false);
    room.clock.advance(59_000);
    expect(room.socket.sent).toHaveLength(length);
    expect(client.status).toEqual({ state: 'open' });
    expect(client.send({ type: 'return' })).toBe(true);
    room.clock.advance(1_000);
    expect(client.send(new Uint8Array(1))).toBe(true);
  });

  test('of the room stops all text, and registering is made up for', async () => {
    const room = await FakeRoom.open();
    const client = await room.joined();
    const resetAt = room.clock.now() + FakeRoom.AHEAD + 60_000;
    room.socket.receive(
      error({ code: 'quota', lane: 'room', reason: 'room', resetAt }),
    );
    await until(() => client.status.state === 'quiet');
    expect(client.status).toEqual({
      state: 'quiet',
      reason: 'used-up',
      resetAt: resetAt - FakeRoom.AHEAD,
    });
    expect(client.send({ type: 'return' })).toBe(false);
    // The room takes these two without a budget.
    expect(client.send({ type: 'kick', seat: 2 })).toBe(true);
    client.retry();
    await settle();
    expect(room.calls).toHaveLength(1);
    expect(room.socket.types).toEqual(['register', 'kick']);
    room.clock.advance(60_000);
    expect(client.status).toEqual({ state: 'open' });
    expect(room.socket.types).toEqual(['register', 'kick', 'register']);
  });

  test('of a resume stops the client until then, also for the player', async () => {
    const room = await FakeRoom.open();
    const client = await room.joined();
    const resetAt = room.clock.now() + FakeRoom.AHEAD + 60_000;
    room.reply = () => ({
      status: 503,
      body: { error: 'quota', reason: 'daily', resetAt },
    });
    room.socket.end(1006);
    await until(() => client.status.state === 'waiting');
    room.clock.advance(700);
    await until(() => client.status.state === 'stopped');
    const { length } = room.calls;
    client.retry();
    await settle();
    expect(room.calls).toHaveLength(length);
    room.clock.advance(60_000);
    client.retry();
    await until(() => room.calls.length === length + 1);
  });
});

describe('what the room says', () => {
  test('a roster counts only with the signature of the pinned key', async () => {
    const room = await FakeRoom.open();
    const client = await room.joined();
    const other = await FakeRoom.open();
    const keys = [other.view().roomKey, client.signingKey];
    room.socket.wire(await other.roster(keys));
    room.socket.wire(await room.roster(keys, 'X'.repeat(24)));
    room.socket.receive(other.view());
    await settle();
    expect(client.roster).toBeNull();
    expect(client.view!.roomKey).toBe(room.view().roomKey);
    room.socket.wire(await room.roster(keys));
    await until(() => client.roster !== null);
    expect(client.roster!.body.members).toHaveLength(2);
  });

  test('a new page takes the seat that was used last', async () => {
    const room = await FakeRoom.open();
    const first = await room.joined();
    first.close();
    const client = await RoomClient.resume(room.deps, null, room.listen);
    await room.welcome(client!);
    expect(client!.signingKey).toBe(first.signingKey);
    await client!.leave();
    expect(room.socket.types).toEqual(['register', 'leave']);
    expect(await RoomClient.resume(room.deps, null, room.listen)).toBeNull();
  });
});
