import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { hashOf, ORIGIN, startLab, token } from '../test/lab';
import type { Client, Lab } from '../test/lab';
import { guest, seen } from '../test/rules';

let lab: Lab;
beforeAll(async () => {
  lab = await startLab();
});
afterAll(() => lab.stop());

const REFUSED = { status: 403, text: '{"error":"refused"}' };
const knockAt = (code: string, name = 'Visitor') => {
  const { resume, body } = guest(name);
  return lab
    .post('/v1/join', { code, ...body })
    .then((reply) => ({ ...reply, resume, proof: body }));
};
const online = (seats: readonly Client[], seat: number, value: boolean) =>
  seen(
    seats,
    ({ view }) =>
      view.seats.find((item) => item.seat === seat)?.online === value,
  );

describe('admission', () => {
  test('S-01 every refused join looks the same', async () => {
    const { room, secret, code, seats } = await lab.table(2);
    const other = await lab.create();
    const join = (body: object) =>
      lab.post('/v1/join', { ...body, ...guest().body });
    const refusals = [
      await join({ room: 'A'.repeat(24), secret }), // unknown room
      await join({ room, secret: other.body.secret }), // wrong proof
      await join({ code: 'AAAAAAAA' }), // unknown code
    ];
    seats[0]!.send({ type: 'lock', locked: true });
    await seen(seats, ({ view }) => view.locked);
    refusals.push(await join({ room, secret }), await join({ code }));
    await lab.advance(31 * 60_000); // nobody ever opened the other room
    refusals.push(
      await join({ room: other.body.room, secret: other.body.secret }),
      await join({ code: other.body.code }),
      await lab.post('/v1/resume', {
        room: other.body.room,
        current: other.resume,
        next: hashOf(token()),
      }),
    );
    for (const { status, text } of refusals)
      expect({ status, text }).toEqual(REFUSED);
  });

  test('S-01 known and unknown rooms take the same number of steps', async () => {
    const { room } = await lab.create().then(({ body }) => body);
    const steps = async (body: object) => {
      await lab.counts();
      await lab.post('/v1/join', { ...body, ...guest().body });
      const { requests, budgetRequests, rows } = await lab.counts();
      return { requests, budgetRequests, rows };
    };
    const secret = 'A'.repeat(22);
    expect(await steps({ room, secret })).toEqual(
      await steps({ room: 'B'.repeat(24), secret }),
    );
  });

  test('S-02 a fourth knock is refused, and an old one cannot be accepted', async () => {
    const { room, code, seats } = await lab.table(2);
    const [owner] = seats;
    const knocks = [];
    for (let index = 0; index < 3; index++)
      knocks.push(await knockAt(code, 'Visitor ' + index));
    expect(knocks.map(({ status }) => status)).toEqual([200, 200, 200]);
    expect(await knockAt(code)).toMatchObject(REFUSED);

    const upgrade = await lab.upgrade(room, knocks[0]!.body.ticket);
    const socket = upgrade.webSocket!;
    const received: unknown[] = [];
    const closed = new Promise<number>((resolve) =>
      socket.addEventListener('close', ({ code }) => resolve(code)),
    );
    socket.addEventListener('message', ({ data }) => received.push(data));
    socket.accept();
    const { knocks: waiting } = await owner!.until(
      (view) => view.knocks?.length === 1,
    );
    expect(waiting![0]!.name).toBe('Visitor 0');
    expect(seats[1]!.view.knocks).toBeUndefined();

    await lab.advance(60_000);
    const admit = { type: 'admit', knock: waiting![0]!.id, accept: true };
    expect(await owner!.refusal(admit)).toBe('refused');
    expect(owner!.view.seats).toHaveLength(2);
    // Before acceptance a visitor learns nothing and may say nothing.
    expect(received).toEqual([
      JSON.stringify({ type: 'knock', until: knocks[0]!.body.until }),
    ]);
    socket.send('{"type":"leave"}');
    expect(await closed).toBe(4003);
    // The expired knocks no longer take a place.
    expect((await knockAt(code)).status).toBe(200);
  });

  test('an accepted knock becomes a seat on the same socket and can resume', async () => {
    const { room, code, seats } = await lab.table(2);
    const visitor = await knockAt(code);
    // The answer was lost: the same proof gets the same knock with a new ticket.
    const again = await lab.post('/v1/join', { code, ...visitor.proof });
    expect(again.body.until).toBe(visitor.body.until);
    expect((await lab.upgrade(room, visitor.body.ticket)).status).toBe(403);
    const connecting = lab.connect(room, again.body.ticket, visitor.resume);
    const { knocks } = await seats[0]!.until((view) => !!view.knocks?.length);
    seats[0]!.send({ type: 'admit', knock: knocks![0]!.id, accept: true });
    const client = await connecting;
    await client.register();
    expect(client.seat).toBe(2);
    await client.rosterOf(3);
    const back = await client.reconnect();
    expect(back.seat).toBe(2);
  });

  test('a rejected knock ends, and only the owner decides', async () => {
    const { room, code, seats } = await lab.table(2);
    const visitor = await knockAt(code);
    const { webSocket } = await lab.upgrade(room, visitor.body.ticket);
    const refusal = new Promise<unknown>((resolve) =>
      webSocket!.addEventListener('message', ({ data }) => {
        if (String(data).includes('refused')) resolve(data);
      }),
    );
    webSocket!.accept();
    const { knocks } = await seats[0]!.until((view) => !!view.knocks?.length);
    const admit = { type: 'admit', knock: knocks![0]!.id, accept: true };
    expect(await seats[1]!.refusal(admit)).toBe('refused');
    seats[0]!.send({ ...admit, accept: false });
    expect(await refusal).toBe('{"type":"error","code":"refused"}');
    await lab.gone(room, 2);
    expect(seats[0]!.view.seats).toHaveLength(2);
  });

  test('parallel joins never share a seat or pass the limit', async () => {
    const { body } = await lab.create();
    const replies = await Promise.all(
      Array.from({ length: 8 }, () =>
        lab.post('/v1/join', {
          room: body.room,
          secret: body.secret,
          ...guest().body,
        }),
      ),
    );
    const seats = replies.flatMap(({ status, body }) =>
      status === 200 ? [body.seat] : [],
    );
    expect(seats.sort()).toEqual([1, 2, 3, 4, 5]);
  });

  test('a repeated join returns the same seat', async () => {
    const { body } = await lab.create();
    const proof = {
      room: body.room,
      secret: body.secret,
      ...guest().body,
    };
    const [first, second] = [
      await lab.post('/v1/join', proof),
      await lab.post('/v1/join', proof),
    ];
    expect(second!.body.seat).toBe(first!.body.seat);
    expect((await lab.upgrade(body.room, first!.body.ticket)).status).toBe(403);
    expect((await lab.upgrade(body.room, second!.body.ticket)).status).toBe(
      101,
    );
  });
});

describe('sockets and seats', () => {
  test('S-03 a foreign or missing Origin never reaches an object', async () => {
    const { body } = await lab.create();
    await lab.counts();
    for (const Origin of [
      '',
      'null',
      'https://evil.test',
      'https://masa.test.evil.test',
    ]) {
      const { status } = await lab.upgrade(body.room, body.ticket, { Origin });
      expect(status).toBe(403);
      const post = await lab.post('/v1/create', guest().body, { Origin });
      expect(post).toMatchObject({ status: 403, text: '' });
    }
    const counts = await lab.counts();
    expect(counts).toMatchObject({ worker: 8, requests: 0, budgetRequests: 0 });
    // The refused attempts did not use the ticket up.
    expect((await lab.upgrade(body.room, body.ticket)).status).toBe(101);
  });

  test('S-04 a ticket works once, for 30 s, in its own room', async () => {
    const { body } = await lab.create();
    const other = await lab.create();
    expect((await lab.upgrade(other.body.room, body.ticket)).status).toBe(403);
    expect((await lab.upgrade(body.room, body.ticket)).status).toBe(101);
    expect((await lab.upgrade(body.room, body.ticket)).status).toBe(403);
    await lab.advance(30_000);
    expect((await lab.upgrade(other.body.room, other.body.ticket)).status).toBe(
      403,
    );
    const parallel = await lab.create();
    const upgrades = await Promise.all(
      Array.from({ length: 5 }, () =>
        lab.upgrade(parallel.body.room, parallel.body.ticket),
      ),
    );
    expect(upgrades.filter(({ status }) => status === 101)).toHaveLength(1);
  });

  test('S-05 the room stamps the sender, and guests cannot reach each other', async () => {
    const { seats } = await lab.table(3);
    const sdp = 'v=0\r\nsecret-address';
    const offer = { type: 'description', to: 1, kind: 'offer', sdp };
    const [host, first, second] = seats as [Client, Client, Client];
    expect(await second.refusal({ ...offer, from: 0 })).toBe('format');
    second.send(offer); // dropped without an answer
    expect(await second.refusal({ ...offer, to: 2 })).toBe('refused');
    host.send(offer);
    const received = await first.when(() =>
      first.frames.find(({ type }) => type === 'description'),
    );
    expect(received).toEqual({
      type: 'description',
      kind: 'offer',
      sdp,
      from: 0,
      connection: 1,
    });
    second.send({
      type: 'candidates',
      to: 0,
      candidates: [
        { candidate: 'candidate:1 x', sdpMid: '0', sdpMLineIndex: 0 },
      ],
    });
    const { from } = (await host.when(() =>
      host.frames.find(({ type }) => type === 'candidates'),
    )) as { from: number };
    expect(from).toBe(2);
    expect(
      first.frames.filter(({ type }) => type === 'description'),
    ).toHaveLength(1);
    expect(second.frames.some(({ type }) => type === 'description')).toBe(
      false,
    );
  });

  test('S-09 a repeated resume rotates once and cancels the earlier ticket', async () => {
    const { room, seats } = await lab.table(2);
    const next = token();
    const request = { room, current: seats[1]!.resume, next: hashOf(next) };
    const first = await lab.post('/v1/resume', request);
    const second = await lab.post('/v1/resume', request);
    expect([first.body.seat, second.body.seat]).toEqual([1, 1]);
    expect((await lab.upgrade(room, first.body.ticket)).status).toBe(403);
    const back = await lab.connect(room, second.body.ticket, next);
    await back.until((view) => view.seats[1]!.connection === 2);
    // The rotated token is the one that counts now.
    expect((await back.reconnect().then((c) => c.view)).you).toBe(1);
  });

  test('S-10 two tabs leave one live socket and no loop', async () => {
    const { room, seats } = await lab.table(2);
    const current = seats[1]!.resume;
    const tabs = [token(), token()];
    const replies = await Promise.all(
      tabs.map((next) =>
        lab.post('/v1/resume', { room, current, next: hashOf(next) }),
      ),
    );
    expect(replies.map(({ status }) => status).sort()).toEqual([200, 403]);
    const winner = replies.find(({ status }) => status === 200)!;
    await lab.connect(room, winner.body.ticket);
    expect(await seats[1]!.closed).toEqual({ code: 4001, reason: 'replaced' });
    await lab.gone(room, 2);
    // Closing the old socket did not take the new one offline.
    expect(seats[0]!.view.seats[1]).toMatchObject({
      online: true,
      connection: 2,
    });
  });

  test('S-11 an old token is refused and changes nothing', async () => {
    const { room, seats } = await lab.table(2);
    const old = seats[1]!.resume;
    const back = await seats[1]!.reconnect();
    const before = (await lab.room(room)).rows;
    const replay = () =>
      lab.post('/v1/resume', { room, current: old, next: hashOf(token()) });
    expect(await replay()).toMatchObject(REFUSED);
    back.drop();
    await online([seats[0]!], 1, false);
    expect(await replay()).toMatchObject(REFUSED);
    expect((await lab.room(room)).rows).toEqual(before);
    expect((await back.reconnect()).seat).toBe(1);
  });

  test('a seat cannot resume more than ten times in ten minutes', async () => {
    const { room, resume } = await lab
      .create()
      .then(({ body, resume }) => ({ ...body, resume }));
    let current = resume;
    const again = async () => {
      const next = token();
      const { status } = await lab.post('/v1/resume', {
        room,
        current,
        next: hashOf(next),
      });
      if (status === 200) current = next;
      return status;
    };
    for (let index = 0; index < 10; index++) expect(await again()).toBe(200);
    expect(await again()).toBe(429);
    await lab.advance(10 * 60_000);
    expect(await again()).toBe(200);
  });
});

describe('the owner', () => {
  test('A-01 after a kick the token, the link and the code are dead', async () => {
    const { room, secret, code, seats } = await lab.table(3);
    const waiting = await knockAt(code);
    seats[0]!.send({ type: 'kick', seat: 1 });
    expect(await seats[1]!.closed).toEqual({ code: 4003, reason: 'removed' });
    const invite = await seats[0]!.when(() =>
      seats[0]!.frames.find((frame) => frame.type === 'invite'),
    );
    await seen([seats[0]!, seats[2]!], ({ view }) => view.seats.length === 2);
    const attempts = [
      await lab.post('/v1/resume', {
        room,
        current: seats[1]!.resume,
        next: hashOf(token()),
      }),
      await lab.post('/v1/join', { room, secret, ...guest().body }),
      await knockAt(code),
    ];
    for (const { status, text } of attempts)
      expect({ status, text }).toEqual(REFUSED);
    expect((await lab.upgrade(room, waiting.body.ticket)).status).toBe(403);
    // The new link and code work, and the others kept their seats.
    if (invite.type !== 'invite') throw new Error('Expected an invite');
    expect((await knockAt(invite.code!)).status).toBe(200);
    const joined = await lab.post('/v1/join', {
      room,
      secret: invite.secret,
      ...guest().body,
    });
    expect(joined.body.seat).toBe(1);
    expect((await seats[2]!.reconnect()).seat).toBe(2);
  });

  test('A-02 a lock stops joins and knocks, not a resume', async () => {
    const { room, secret, code, seats } = await lab.table(2);
    const waiting = await knockAt(code);
    const connecting = lab.connect(room, waiting.body.ticket);
    const { knocks } = await seats[0]!.until((view) => !!view.knocks?.length);
    seats[0]!.send({ type: 'lock', locked: true });
    await seen(seats, ({ view }) => view.locked);
    expect(
      await lab.post('/v1/join', { room, secret, ...guest().body }),
    ).toMatchObject(REFUSED);
    expect(await knockAt(code)).toMatchObject(REFUSED);
    const admit = { type: 'admit', knock: knocks![0]!.id, accept: true };
    expect(await seats[0]!.refusal(admit)).toBe('refused');
    await connecting;
    expect((await seats[1]!.reconnect()).seat).toBe(1);
    seats[0]!.send({ type: 'lock', locked: false });
    await seats[0]!.until((view) => !view.locked);
    expect(
      (await lab.post('/v1/join', { room, secret, ...guest().body })).status,
    ).toBe(200);
  });

  test('guests have no owner rights, and a leaving owner passes them on', async () => {
    const { seats } = await lab.table(3);
    for (const message of [
      { type: 'kick', seat: 2 },
      { type: 'lock', locked: true },
      { type: 'rotate' },
      { type: 'next' },
    ])
      expect(await seats[1]!.refusal(message)).toBe('refused');
    expect(await seats[0]!.refusal({ type: 'kick', seat: 0 })).toBe('refused');
    // Seat 1 is offline, so the rights go to seat 2.
    seats[1]!.drop();
    await online([seats[0]!], 1, false);
    seats[0]!.send({ type: 'leave' });
    expect((await seats[0]!.closed).code).toBe(1000);
    const view = await seats[2]!.until(({ owner }) => owner === 2);
    expect(view.seats.map(({ seat }) => seat)).toEqual([1, 2]);
  });
});

describe('life of a room', () => {
  test('an empty room disappears after 30 minutes with everything it stored', async () => {
    const { room, seats } = await lab.table(2);
    await lab.advance(30 * 60_000);
    await lab.alarm(room); // the first alarm finds players and moves on
    for (const seat of seats) seat.drop();
    await lab.gone(room);
    const { rows, alarm } = await lab.room(room);
    expect(rows).toHaveLength(1);
    expect(alarm! - lab.now()).toBeLessThanOrEqual(30 * 60_000);
    await lab.advance(29 * 60_000);
    await lab.alarm(room);
    const back = await seats[0]!.reconnect();
    back.drop();
    await lab.gone(room);
    await lab.advance(30 * 60_000);
    await lab.alarm(room);
    await expect
      .poll(() => lab.room(room))
      .toEqual({ rows: [], attachments: [], alarm: null });
    expect(
      await lab.post('/v1/resume', {
        room,
        current: back.resume,
        next: hashOf(token()),
      }),
    ).toMatchObject(REFUSED);
  });

  test('a busy room ends after 12 hours', async () => {
    const { room, seats } = await lab.table(2);
    await lab.advance(12 * 3_600_000);
    await lab.alarm(room);
    expect(await seats[0]!.closed).toEqual({ code: 4004, reason: 'expired' });
    expect((await lab.room(room)).rows).toEqual([]);
  });

  test('the last seat to leave removes the room at once', async () => {
    const { room, seats } = await lab.table(2);
    for (const seat of seats) seat.send({ type: 'leave' });
    await Promise.all(seats.map(({ closed }) => closed));
    expect(await lab.room(room)).toEqual({
      rows: [],
      attachments: [],
      alarm: null,
    });
  });

  test('eviction keeps the room, the seats, the rights and the open sockets', async () => {
    const { room, seats } = await lab.table(3);
    seats[0]!.send({ type: 'lock', locked: true });
    await seen(seats, ({ view }) => view.locked);
    const before = seats[2]!.view;
    await lab.counts();
    await lab.evict(room);
    seats[0]!.send({ type: 'lock', locked: false });
    const after = await seats[2]!.until((view) => !view.locked);
    expect(after).toEqual({ ...before, locked: false, now: after.now });
    expect((await lab.counts()).boots).toBe(1);
    expect((await seats[1]!.reconnect()).seat).toBe(1);
  });

  test('a restart of the whole runtime keeps rooms, seats and budget', async () => {
    const persist = mkdtempSync(join(tmpdir(), 'masa-room-'));
    try {
      const first = await startLab({ persist });
      const { room, seats } = await first.match(2);
      const ledger = (await first.budget()).rows;
      const { match } = seats[1]!.view;
      const { resume } = seats[1]!;
      await first.stop();
      const second = await startLab({ persist });
      const next = token();
      const { body } = await second.post('/v1/resume', {
        room,
        current: resume,
        next: hashOf(next),
      });
      const back = await second.connect(room, body.ticket, next);
      await back.when(() => back.view);
      expect(back.seat).toBe(1);
      expect(back.view.match).toEqual(match);
      expect((await second.budget()).rows).toEqual(ledger);
      await second.stop();
    } finally {
      rmSync(persist, { recursive: true, force: true });
    }
  }, 15_000);

  test('a failed write changes nothing and tells nobody', async () => {
    const { seats, room, secret } = await lab.table(2);
    await lab.set({ writesFail: true });
    const { status, text } = await lab.post('/v1/join', {
      room,
      secret,
      ...guest().body,
    });
    expect({ status, text }).toEqual({
      status: 503,
      text: '{"error":"unavailable"}',
    });
    const lock = { type: 'lock', locked: true };
    expect(await seats[0]!.outcome(lock)).toBe('unavailable');
    await lab.set({ writesFail: false });
    const back = await seats[1]!.reconnect();
    expect(back.view.locked).toBe(false);
    expect(back.view.seats).toHaveLength(2);
  });
});

describe('hostile input', () => {
  test('malformed HTTP is refused before any object is called', async () => {
    const { body } = guest();
    const room = 'A'.repeat(24);
    const secret = 'A'.repeat(22);
    await lab.counts();
    const bad: [string, unknown][] = [
      ['/v1/create', 'not json'],
      ['/v1/create', '[]'],
      ['/v1/create', 'null'],
      ['/v1/create', { ...body, extra: 1 }],
      ['/v1/create', { ...body, name: '' }],
      ['/v1/create', { ...body, name: ' x' }],
      ['/v1/create', { ...body, name: 'a\u202eb' }],
      ['/v1/create', { ...body, name: 'a\nb' }],
      ['/v1/create', { ...body, name: 'x'.repeat(25) }],
      ['/v1/create', { ...body, resume: 'x' }],
      ['/v1/create', { ...body, name: 'x', pad: 'x'.repeat(2_000) }],
      ['/v1/join', { ...body, room: room.toLowerCase(), secret }],
      ['/v1/join', { ...body, room: '../' + room, secret }],
      ['/v1/join', { ...body, code: 'AAAA' }],
      ['/v1/resume', { room, current: 'x', next: body.resume }],
      ['/v1/other', body],
    ];
    for (const [path, value] of bad)
      expect(await lab.post(path, value)).toMatchObject({
        status: 400,
        text: '{"error":"format"}',
      });
    expect((await lab.post('/v1/create?x=1', body)).status).toBe(403);
    expect((await lab.fetch('/v1/create', { method: 'GET' })).status).toBe(404);
    for (const protocol of [
      'masa.v1',
      `masa.v1, ${room}`,
      `other, ${room}.${secret}`,
    ])
      expect(
        (
          await lab.upgrade(room, secret, {
            'Sec-WebSocket-Protocol': protocol,
          })
        ).status,
      ).toBe(403);
    expect(await lab.counts()).toMatchObject({
      requests: 0,
      budgetRequests: 0,
      rows: 0,
    });
  });

  test('malformed socket messages get one error and change nothing', async () => {
    const { room, seats } = await lab.table(2);
    const guestSeat = seats[1]!;
    const before = (await lab.room(room)).rows;
    for (const message of [
      '',
      'null',
      '[]',
      '{"type":"constructor"}',
      '{"type":"__proto__"}',
      '['.repeat(9_000),
      { type: 'leave', extra: 1 },
      { type: 'missing', seat: -1 },
      { type: 'missing', seat: 6 },
      { type: 'description', to: 0, kind: 'offer', sdp: 'x' },
      {
        type: 'description',
        to: 0,
        kind: 'offer',
        sdp: 'v=0' + 'x'.repeat(12_288),
      },
      { type: 'candidates', to: 0, candidates: [] },
      { type: 'register', signingKey: '04', relayKey: null },
      { type: 'register', signingKey: '04' + '1'.repeat(128), relayKey: null },
    ])
      expect(await guestSeat.refusal(message)).toBe('format');
    expect(await guestSeat.refusal('{"payload":{},"version":1}')).toBe(
      'refused',
    );
    expect((await lab.room(room)).rows).toEqual(before);
  });

  test.each([
    ['text', 'x'.repeat(16_385)],
    ['multi-byte text', 'ğ'.repeat(8_200)],
    ['a relay frame', new Uint8Array(4_097)],
  ])('closes the socket on oversized %s', async (_, message) => {
    const { seats } = await lab.table(2);
    seats[1]!.send(message);
    expect((await seats[1]!.closed).code).toBe(1009);
    await online([seats[0]!], 1, false);
  });

  test('a flood closes the sender only, and hibernation does not reset the count', async () => {
    const { room, seats } = await lab.table(2);
    const valid = { type: 'state', match: null };
    const { length } = seats[1]!.frames;
    for (let index = 0; index < 130; index++) seats[1]!.send(valid);
    await seats[1]!.when(() => seats[1]!.frames.length === length + 130);
    await lab.evict(room);
    for (let index = 0; index < 21; index++) seats[1]!.send(valid);
    expect(await seats[1]!.closed).toEqual({ code: 4008, reason: 'rate' });
    seats[0]!.send({ type: 'lock', locked: true });
    await seats[0]!.until((view) => view.locked);
  });

  test('the address rate limit answers with a typed error', async () => {
    // Miniflare counts per minute of the wall clock. All calls have to be in the same one.
    const left = 60_000 - (Date.now() % 60_000);
    if (left < 10_000) await new Promise((next) => setTimeout(next, left + 50));
    const headers = { 'CF-Connecting-IP': '2001:db8:1:2:3::4' };
    const neighbour = { 'CF-Connecting-IP': '2001:db8:1:2:ffff::9' };
    const statuses = [];
    for (let index = 0; index < 6; index++)
      statuses.push(
        await lab.post(
          '/v1/create',
          guest().body,
          index % 2 ? headers : neighbour,
        ),
      );
    expect(statuses.map(({ status }) => status)).toEqual([
      200, 200, 200, 200, 200, 429,
    ]);
    expect(statuses[5]!.text).toBe('{"error":"rate"}');
    // Guessing tickets is limited too, before an object is called.
    const room = 'A'.repeat(24);
    const guesses = [];
    for (let index = 0; index < 31; index++)
      guesses.push((await lab.upgrade(room, 'A'.repeat(22), headers)).status);
    expect(guesses.slice(0, 30).every((status) => status === 403)).toBe(true);
    expect(guesses[30]).toBe(429);
  });
});

test('nothing secret is stored, attached or logged in clear', async () => {
  const own = await startLab();
  const { room, secret, code, seats } = await own.table(2);
  const canaries = [secret, code, seats[0]!.resume, seats[1]!.resume];
  seats[0]!.send({
    type: 'description',
    to: 1,
    kind: 'offer',
    sdp: 'v=0 canary-sdp 192.0.2.77',
  });
  seats[1]!.send({
    type: 'candidates',
    to: 0,
    candidates: [
      {
        candidate: 'candidate:1 192.0.2.78',
        sdpMid: null,
        sdpMLineIndex: null,
      },
    ],
  });
  await seats[0]!.when(() =>
    seats[0]!.frames.find(({ type }) => type === 'candidates'),
  );
  canaries.push('canary-sdp', '192.0.2.77', '192.0.2.78');
  const next = token();
  const { body } = await own.post(
    '/v1/resume',
    { room, current: seats[1]!.resume, next: hashOf(next) },
    { 'CF-Connecting-IP': '192.0.2.79' },
  );
  canaries.push(next, body.ticket, '192.0.2.79');
  const stored = JSON.stringify([await own.room(room), await own.budget()]);
  await own.stop();
  for (const canary of canaries) {
    expect(stored).not.toContain(canary);
    expect(own.logged.join('\n')).not.toContain(canary);
  }
  // The probe itself works: the public name is stored, and the runtime did log.
  expect(stored).toContain('Guest 1');
  expect(own.logged.length).toBeGreaterThan(0);
});

test('a separate Pages origin needs configuration for both create and connect', async () => {
  const Origin = 'https://example.github.io';
  const request = {
    method: 'POST',
    headers: { Origin },
    body: JSON.stringify(guest().body),
  };
  const denied = await lab.fetch('/v1/create', request);
  expect(denied.status).toBe(403);
  expect(denied.headers.has('Access-Control-Allow-Origin')).toBe(false);
  // The lab's usual fetch helper always adds an Origin.
  const missing = await lab.mf.dispatchFetch(ORIGIN + '/v1/create', {
    method: request.method,
    body: request.body,
  });
  expect(missing.status).toBe(403);
  const configured = await startLab({ vars: { ALLOWED_ORIGINS: Origin } });
  try {
    const response = await configured.fetch('/v1/create', request);
    expect(response.status).toBe(200);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(Origin);
    expect(response.headers.get('Vary')).toBe('Origin');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const { room, ticket } = (await response.json()) as {
      room: string;
      ticket: string;
    };
    expect((await configured.upgrade(room, ticket, { Origin })).status).toBe(
      101,
    );
  } finally {
    await configured.stop();
  }
});

test('health tells nothing about rooms and calls no object', async () => {
  await lab.counts();
  const response = await lab.fetch('/v1/health', { method: 'GET' });
  expect(await response.json()).toEqual({ ok: true, version: 1, relay: true });
  expect(await lab.counts()).toMatchObject({ requests: 0, budgetRequests: 0 });
});
