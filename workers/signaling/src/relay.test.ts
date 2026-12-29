import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { hashOf, startLab, token } from '../test/lab';
import type { Client, Lab } from '../test/lab';
import { askRemoval, frameTo, guest, lose, seen } from '../test/rules';
import { COST, dayOf, newLedger } from './ledger';

const DAY = 86_400_000;
const relayed = (seat: Client) =>
  seat.frames.flatMap((frame) => (frame.type === 'relay' ? [frame.bytes] : []));
const arrived = (seat: Client, count: number) =>
  seat.when(() => relayed(seat).length >= count && relayed(seat));
const leasesOf = async (lab: Lab) =>
  JSON.parse((await lab.budget()).rows[0]!).relay.rows / COST.relay.rows;

describe('routing', () => {
  let lab: Lab;
  beforeAll(async () => {
    lab = await startLab();
  });
  afterAll(() => lab.stop());

  test('stamps the sender and gives each receiver its own record', async () => {
    const { seats } = await lab.table(3);
    const [host, first, second] = seats as [Client, Client, Client];
    first.send(frameTo(0));
    const [bytes] = await arrived(host, 1);
    expect([bytes![4], bytes![5]]).toEqual([1, 0]);
    const broadcast = frameTo(255, 64, 2);
    broadcast[8] = 11;
    broadcast[8 + 66] = 22;
    host.send(broadcast);
    const [one] = await arrived(first, 1);
    const [two] = await arrived(second, 1);
    expect([one![4], one![5], one![8], one!.length]).toEqual([0, 255, 11, 72]);
    expect([two![4], two![5], two![8], two!.length]).toEqual([0, 255, 22, 72]);
  });

  test('refuses wrong frames without spending credit', async () => {
    const { seats } = await lab.table(3);
    const [host, first, second] = seats as [Client, Client, Client];
    const spoofed = frameTo(0);
    spoofed[4] = 0;
    expect(await second.refusal(spoofed)).toBe('format');
    expect(await second.refusal(new Uint8Array(5))).toBe('format');
    expect(await second.refusal(frameTo(0).slice(0, 40))).toBe('format');
    expect(await second.refusal(frameTo(1))).toBe('offline');
    expect(await second.refusal(frameTo(255, 64, 2))).toBe('offline');
    expect(await second.refusal(frameTo(0, 64, 1, 2))).toBe('epoch');
    expect(await host.refusal(frameTo(255, 64, 1))).toBe('offline');
    expect(await host.refusal(frameTo(3))).toBe('offline');
    first.drop();
    await host.until((view) => !view.seats[1]!.online);
    expect(await host.refusal(frameTo(1))).toBe('offline');
    expect(relayed(host)).toEqual([]);
  });

  test('a removed seat cannot relay, and the old epoch is closed', async () => {
    const { seats } = await lab.match(3);
    seats[1]!.send(frameTo(0));
    await arrived(seats[0]!, 1);
    const { start } = seats[0]!.view.match;
    const others = await lose(lab, seats, seats[2]!);
    await askRemoval(others, 2);
    for (const seat of others)
      seat.wire(
        await seat.sign({
          kind: 'CONSENT',
          room: seat.room,
          start: start!,
          epoch: 1,
          seat: seat.seat,
          removed: 2,
          tip: { revision: 0, hash: start! },
        }),
      );
    await seen(others, (seat) => seat.grants().length > 0);
    const back = await seats[2]!.reconnect();
    expect(await back.refusal(frameTo(0))).toBe('removed');
    expect(await others[1]!.refusal(frameTo(0))).toBe('epoch');
    others[1]!.send(frameTo(0, 64, 1, 2));
    await arrived(others[0]!, 2);
  });

  test('idle batches cannot open, drain or renew a game lease', async () => {
    const { room, seats } = await lab.table(2);
    const before = await leasesOf(lab);
    const idle = frameTo(0);
    idle[4] = 254;
    seats[1]!.send(idle);
    seats[1]!.send(frameTo(0));
    for (let i = 0; i < 40; i++) seats[1]!.send(idle);
    await arrived(seats[0]!, 40);
    await lab.evict(room);
    for (let i = 1; i < 300; i++) {
      if (i % 70 === 0) {
        await arrived(seats[0]!, i + 39);
        await lab.advance(61_000);
      }
      seats[1]!.send(frameTo(0));
    }
    seats[1]!.send(idle);
    await arrived(seats[0]!, 339);
    expect(relayed(seats[0]!)).toHaveLength(339);
    expect((await leasesOf(lab)) - before).toBe(1);
  });

  test('credit survives hibernation, and one lease costs one row here and one in the ledger', async () => {
    const { room, seats } = await lab.table(2);
    const before = await leasesOf(lab);
    await lab.counts();
    let sent = 0;
    for (let block = 0; block < 7; block++) {
      for (let index = 0; index < 50; index++, sent++)
        seats[1]!.send(frameTo(0));
      await arrived(seats[0]!, sent);
      await lab.evict(room);
      await lab.advance(30_000);
    }
    const counts = await lab.counts();
    expect(counts).toMatchObject({ messages: 350, rows: 2, budgetRows: 2 });
    expect((await leasesOf(lab)) - before).toBe(2);
    expect(relayed(seats[0]!)).toHaveLength(350);
  });

  test('a new UTC day needs a new lease and a new room block', async () => {
    const { seats } = await lab.table(2);
    seats[1]!.send(frameTo(0));
    await arrived(seats[0]!, 1);
    // Rooms live 12 h, so go to shortly before midnight first.
    const fresh = await (async () => {
      await lab.advance(DAY - (lab.now() % DAY) - 60_000);
      return lab.table(2);
    })();
    fresh.seats[1]!.send(frameTo(0));
    await arrived(fresh.seats[0]!, 1);
    await lab.advance(120_000);
    fresh.seats[1]!.send(frameTo(0));
    await arrived(fresh.seats[0]!, 2);
    fresh.seats[0]!.send({ type: 'lock', locked: true });
    await seen(fresh.seats, ({ view }) => view.locked);
    const ledger = JSON.parse((await lab.budget()).rows[0]!);
    expect(ledger.relay.rows).toBe(COST.relay.rows);
    expect(ledger.rooms.rows).toBe(94);
  });
});

test('the kill switch stops the relay and nothing else', async () => {
  for (const RELAY of ['off', '', 'ON']) {
    const lab = await startLab({ vars: { RELAY } });
    const { seats } = await lab.table(2);
    expect(seats[0]!.view.relay).toBe('off');
    expect(await seats[1]!.refusal(frameTo(0))).toBe('relay-off');
    expect(await leasesOf(lab)).toBe(0);
    seats[0]!.send({ type: 'lock', locked: true });
    await seen(seats, ({ view }) => view.locked);
    await lab.stop();
  }
});

test('a missing share closes the service', async () => {
  const lab = await startLab({ vars: { ACCOUNT_SHARE: '' } });
  expect((await lab.create()).body).toMatchObject({
    error: 'quota',
    reason: 'daily',
  });
  await lab.stop();
});

describe('quota exhaustion', () => {
  /** 1% of the account: 850 rows for rooms, 300 DO requests for the relay. */
  const vars = { ACCOUNT_SHARE: '0.01' };

  test('existing room views reflect relay scarcity and the next UTC day', async () => {
    const lab = await startLab({ vars });
    try {
      const { room, seats } = await lab.table(2);
      const [host, guest] = seats as [Client, Client];
      expect(host.view.relay).toBe('on');
      // At 1% share, the fourteenth lease crosses 70% of 300 requests.
      const ledger = newLedger(dayOf(lab.now()));
      await lab.writeLedger(
        JSON.stringify({
          ...ledger,
          rooms: COST.rooms,
          relay: {
            workerRequests: 0,
            requests: 13 * COST.relay.requests,
            rows: 13 * COST.relay.rows,
            activeMs: 13 * COST.relay.activeMs,
          },
        }),
      );
      guest.send(frameTo(0));
      await arrived(host, 1);
      await lab.evict(room);
      host.send({ type: 'lock', locked: true });
      await seen(seats, ({ view }) => view.locked);
      expect(guest.view.relay).toBe('scarce');
      await lab.advance(DAY - (lab.now() % DAY));
      host.send({ type: 'lock', locked: false });
      await seen(seats, ({ view }) => !view.locked);
      expect(guest.view.relay).toBe('on');
    } finally {
      await lab.stop();
    }
  });

  test('rooms: link only from 85%, none from 95%, running rooms continue', async () => {
    const lab = await startLab({ vars });
    const running = await lab.match(2);
    const replies = await Promise.all(
      Array.from({ length: 20 }, () => lab.create()),
    );
    const open = replies.filter(({ status }) => status === 200);
    const closed = replies.filter(({ status }) => status === 503);
    // Nine blocks fit into 850 rows, one was used before.
    expect([open.length, closed.length]).toEqual([8, 12]);
    expect(open.filter(({ body }) => body.code === null)).toHaveLength(1);
    const { body, text } = closed[0]!;
    expect(body).toEqual({
      error: 'quota',
      reason: 'daily',
      resetAt: Math.ceil(lab.now() / DAY) * DAY,
    });
    expect(text).not.toContain('room');

    // A link-only room still works, also after a new link.
    const linkOnly = open.find(({ body }) => body.code === null)!;
    const host = await lab.connect(linkOnly.body.room, linkOnly.body.ticket);
    const invite = await host.ask({ type: 'rotate' }, 'invite');
    expect(invite.code).toBeNull();
    const joined = await lab.post('/v1/join', {
      room: linkOnly.body.room,
      secret: invite.secret,
      ...guest().body,
    });
    expect(joined.status).toBe(200);

    // The running match keeps signaling, resume and its change of members.
    const back = await running.seats[1]!.reconnect();
    back.send({ type: 'description', to: 0, kind: 'offer', sdp: 'v=0' });
    await running.seats[0]!.when(() =>
      running.seats[0]!.frames.find(({ type }) => type === 'description'),
    );

    await lab.advance(DAY - (lab.now() % DAY));
    expect((await lab.create()).status).toBe(200);
    await lab.stop();
  });

  test('a room that used its block needs another one', async () => {
    const lab = await startLab({ vars });
    const { room, seats } = await lab.table(3);
    const others = await Promise.all(
      Array.from({ length: 7 }, () => lab.create()),
    );
    expect(others.every(({ status }) => status === 200)).toBe(true);
    const chatter = async (count: number) => {
      for (let sent = 0; sent < count; sent += 50) {
        await lab.advance(30_000);
        const frames = seats[1]!.frames.length;
        for (let index = 0; index < 50; index++)
          seats[1]!.send({ type: 'state', match: null });
        await seats[1]!.when(() => seats[1]!.frames.length >= frames + 50);
      }
    };
    const errors = (seat = 1) =>
      seats[seat]!.frames.flatMap((frame) =>
        frame.type === 'error' ? [frame] : [],
      );
    await chatter(250); // passes the block and takes the ninth and last one
    expect(errors()).toEqual([]);
    await lab.evict(room);
    await lab.counts();
    for (let sent = 0; sent < 300 && errors(2).length === 0; sent += 50) {
      await lab.advance(30_000);
      const frames = seats[2]!.frames.length;
      for (let index = 0; index < 50; index++)
        seats[2]!.send({ type: 'state', match: null });
      await Promise.race([
        seats[2]!.closed,
        seats[2]!.when(() => seats[2]!.frames.length >= frames + 50),
      ]);
    }
    expect(errors(2).at(-1)).toMatchObject({
      code: 'quota',
      lane: 'room',
      reason: 'daily',
    });
    // It went on after that, so it was cut off.
    expect((await seats[2]!.closed).code).toBe(4008);
    // The budget was asked once, not once per message.
    expect((await lab.counts()).budgetRequests).toBe(1);
    const next = token();
    const refused = await lab.post('/v1/resume', {
      room,
      current: seats[2]!.resume,
      next: hashOf(next),
    });
    expect(refused.body.error).toBe('quota');
    // The relay has its own budget and goes on.
    await lab.advance(30_000);
    seats[1]!.send(frameTo(0));
    await arrived(seats[0]!, 1);
    // Tomorrow the same token still works.
    await lab.advance(DAY - (lab.now() % DAY));
    expect((await seats[2]!.reconnect()).seat).toBe(2);
    await lab.stop();
  });

  test('relay: no first lease from 70%, renewals until 95%, then a typed pause', async () => {
    const lab = await startLab({ vars });
    // Keep the simulated traffic within one UTC quota day.
    await lab.advance(DAY - (lab.now() % DAY));
    const table = await lab.table(2);
    const send = async (count: number, from = 0) => {
      const [host, sender] = table.seats as [Client, Client];
      for (let sent = 0; sent < count; sent += 50) {
        await lab.advance(30_000);
        for (let index = 0; index < 50; index++) sender.send(frameTo(0));
        await arrived(host, from + sent + 50);
      }
    };
    // 14 leases of 16 requests reach 70% of 300. This room holds all of them.
    await send(14 * 300);
    expect(await leasesOf(lab)).toBe(14);
    const late = await lab.table(2);
    expect(late.seats[0]!.view.relay).toBe('scarce');
    late.seats[1]!.send(frameTo(0));
    const refused = await late.seats[1]!.when(() =>
      late.seats[1]!.frames.find((frame) => frame.type === 'error'),
    );
    expect(refused).toMatchObject({
      code: 'quota',
      lane: 'relay',
      reason: 'daily',
    });
    // The host pauses too, although it sent nothing.
    await late.seats[0]!.when(() =>
      late.seats[0]!.frames.find((frame) => frame.type === 'error'),
    );
    await send(4 * 300, 14 * 300);
    expect(await leasesOf(lab)).toBe(18);
    await lab.advance(30_000);
    const error = await table.seats[1]!.ask(frameTo(0), 'error');
    expect(error).toMatchObject({ code: 'quota', lane: 'relay' });
    // Signaling is not affected.
    table.seats[0]!.send({ type: 'lock', locked: true });
    await seen(table.seats, ({ view }) => view.locked);
    await lab.stop();
  }, 60_000);
});
