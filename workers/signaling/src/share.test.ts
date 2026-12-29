import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { consentOf, hashOf, openingOf, startLab, token } from '../test/lab';
import type { Client, Lab } from '../test/lab';
import { askRemoval, frameTo, guest, lose, seen } from '../test/rules';
import { SEAT_SHARE } from './limits';

/** What one seat does must not hurt the others, and honest play must not look like abuse. */
let lab: Lab;
beforeAll(async () => {
  lab = await startLab();
});
afterAll(() => lab.stop());

const STATE = { type: 'state', match: null };
const codes = (seat: Client) =>
  seat.frames.flatMap((frame) => (frame.type === 'error' ? [frame.code] : []));
const rowsOf = async (run: () => Promise<unknown>) => {
  await lab.counts();
  await run();
  return (await lab.counts()).rows;
};
/** Sends `count` messages, and waits until the room handled them or closed the socket. */
async function flood(seat: Client, message: object | string, count: number) {
  for (let index = 0; index < count; index++) seat.send(message);
  seat.send('x');
  const from = seat.frames.length;
  return Promise.race([
    seat.closed.then(({ code }) => code),
    seat
      .when(() =>
        seat.frames
          .slice(from)
          .some((frame) => frame.type === 'error' && frame.code === 'format'),
      )
      .then(() => 'open' as const),
  ]);
}
const join = async (room: string, secret: string) => {
  const { resume, body } = guest();
  const reply = await lab.post('/v1/join', { room, secret, ...body });
  expect(reply.status).toBe(200);
  const client = await lab.connect(room, reply.body.ticket, resume);
  await client.register();
  return client;
};

describe('rates belong to a seat', () => {
  test('a guest who reconnects cannot close the owner, and its own count goes on', async () => {
    const { seats } = await lab.table(3);
    const [host] = seats as [Client];
    let hostile = seats[1]!;
    const outcomes: (number | 'open')[] = [];
    for (let round = 0; round < 10; round++) {
      outcomes.push(await flood(hostile, STATE, 50));
      if (outcomes.at(-1) !== 'open') break;
      hostile = await hostile.reconnect();
    }
    expect(outcomes.at(-1)).toBe(4008);
    expect(outcomes.length).toBeLessThanOrEqual(4);
    await host.ask({ type: 'kick', seat: 1 }, 'invite');
    expect(host.view.seats.map(({ seat }) => seat)).toEqual([0, 2]);
  });
});

describe('faults belong to a player', () => {
  test.each(['leave', 'kick'] as const)(
    'the next player on a seat starts fresh after a %s',
    async (how) => {
      const { room, secret, seats } = await lab.table(2);
      for (let index = 0; index < 20; index++) await seats[1]!.refusal('x');
      let invite = secret;
      if (how === 'leave') seats[1]!.send({ type: 'leave' });
      else
        invite = (await seats[0]!.ask({ type: 'kick', seat: 1 }, 'invite'))
          .secret;
      await seats[1]!.closed;
      await lab.evict(room);
      const next = await join(room, invite);
      expect(next.view?.you ?? 1).toBe(1);
      expect(await next.refusal('x')).toBe('format');
      expect(await flood(next, 'x', 5)).toBe('open');
    },
  );

  test('one invite lets a limited number of players in', async () => {
    const { room, secret, seats } = await lab.table(2);
    for (let index = 1; index < 20; index++) {
      const client = await join(room, secret);
      client.send({ type: 'leave' });
      await client.closed;
    }
    const again = () => lab.post('/v1/join', { room, secret, ...guest().body });
    expect((await again()).status).toBe(403);
    const invite = await seats[0]!.ask({ type: 'rotate' }, 'invite');
    await join(room, invite.secret);
  });
});

describe('honest play is no fault', () => {
  test('candidates for a seat that is not the hub are dropped', async () => {
    const { seats } = await lab.table(3);
    const candidate = {
      candidate: 'candidate:1 x',
      sdpMid: '0',
      sdpMLineIndex: 0,
    };
    const late = { type: 'candidates', to: 2, candidates: [candidate] };
    expect(await flood(seats[1]!, late, 40)).toBe('open');
    expect(codes(seats[1]!)).toEqual(['format']);
    expect(seats[2]!.frames.some(({ type }) => type === 'candidates')).toBe(
      false,
    );
  });

  test('relay frames after the end of the quota are dropped, and each socket is told once', async () => {
    const { seats } = await lab.table(2);
    await lab.set({ budgetDown: true });
    try {
      for (let index = 0; index < 40; index++) seats[1]!.send(frameTo(0));
      expect(await seats[1]!.refusal('x')).toBe('quota');
      expect(await flood(seats[1]!, STATE, 1)).toBe('open');
      expect(codes(seats[1]!).filter((code) => code === 'quota')).toHaveLength(
        1,
      );
      expect(codes(seats[0]!)).toEqual(['quota']);
      const back = await seats[1]!.reconnect();
      await back.rosterOf(2);
      expect(await back.refusal(frameTo(0))).toBe('quota');
    } finally {
      await lab.set({ budgetDown: false });
    }
  });
});

describe('writes', () => {
  test('a command that changes nothing writes nothing', async () => {
    const { seats } = await lab.table(2);
    const [host] = seats as [Client];
    expect(
      await rowsOf(async () => {
        for (let index = 0; index < 5; index++) {
          await host.ask({ type: 'lock', locked: false }, 'room');
          await host.ask({ type: 'next' }, 'room');
        }
      }),
    ).toBe(0);
  });

  test('locking, new keys and false reports are limited per seat', async () => {
    const { seats } = await lab.table(3);
    const [host, first] = seats as [Client, Client];
    const rows = await rowsOf(async () => {
      for (let index = 0; index < 40; index++)
        host.send({ type: 'lock', locked: index % 2 === 0 });
      await host.refusal('x');
      for (let index = 0; index < 30; index++) {
        first.key = undefined as never;
        await first.register();
      }
      expect(await flood(first, STATE, 1)).toBe('open');
    });
    expect(rows).toBeLessThanOrEqual(40);
    expect(codes(host)).toContain('rate');
    expect(codes(first)).toContain('rate');
    // An owner without writes left can still kick.
    await host.ask({ type: 'kick', seat: 1 }, 'invite');
  });

  test('a seat that is reported again and again can always return', async () => {
    const { seats } = await lab.match(4);
    const [host, victim, hostile] = seats as [Client, Client, Client];
    let reports = 0;
    for (const reporter of [hostile, host]) {
      for (let index = 0; index < 25; index++) {
        const from = codes(reporter).length;
        reporter.send({ type: 'missing', seat: 1 });
        await reporter.when(
          () =>
            codes(reporter).length > from ||
            reporter.view.match.away.length === 1,
        );
        if (codes(reporter).length > from) break;
        reports++;
        await victim.until((view) => view.match.away.length === 1);
        victim.send({ type: 'return' });
        await seen(seats, ({ view }) => view.match.away.length === 0);
      }
    }
    // Their first key took one of the 20 writes of each.
    expect(reports).toBe(38);
    expect(codes(victim)).toEqual([]);
  });
});

describe('the lifetime cap of a room', () => {
  test('one guest can spend only its share, and the room goes on', async () => {
    const { room, seats } = await lab.table(3);
    const [host, hostile, other] = seats as [Client, Client, Client];
    let outcome: number | 'open' = 'open';
    for (let round = 0; round < 12 && outcome === 'open'; round++) {
      await lab.advance(60_000);
      outcome = await flood(hostile, STATE, 100);
    }
    expect(outcome).toBe(4008);
    expect(
      hostile.frames.findLast(({ type }) => type === 'error'),
    ).toMatchObject({ code: 'quota', reason: 'seat' });
    const refused = await lab.post('/v1/resume', {
      room,
      current: hostile.resume,
      next: hashOf(token()),
    });
    expect(refused).toMatchObject({
      status: 503,
      body: { error: 'quota', reason: 'seat' },
    });
    const { allowance } = JSON.parse((await lab.room(room)).rows[0]!);
    expect(allowance.total).toBeLessThanOrEqual(
      1 + Math.ceil(SEAT_SHARE / 240),
    );
    await other.reconnect();
    await host.ask({ type: 'kick', seat: 1 }, 'invite');
  });

  test('what a seat used as the owner is not a part of its share as a guest', async () => {
    const { room, seats, start } = await lab.match(3);
    const [host] = seats as [Client];
    for (let used = 0; used <= SEAT_SHARE; used += 100) {
      await lab.advance(60_000);
      expect(await flood(host, STATE, 100)).toBe('open');
    }
    const others = await lose(lab, seats, host);
    await askRemoval(others, 0);
    for (const seat of others) seat.wire(await consentOf(seat, 0, start.tip));
    await seen(others, (seat) => seat.grants().length > 0);
    others[0]!.wire(
      await openingOf(others, others[0]!.grants()[0]!, start.tip),
    );
    await seen(others, ({ view }) => view.owner === 1);
    const uses = async (seat: number) => {
      const { rows, attachments } = await lab.room(room);
      const { entries } = JSON.parse(rows[0]!).seats.find(
        (item: { seat: number }) => item.seat === seat,
      );
      const { traffic } = JSON.parse(attachments[0]!);
      return { entries, used: traffic.seats[seat]?.used ?? 0 };
    };
    expect(await uses(0)).toEqual({ entries: 0, used: 0 });

    // The former owner comes back as a guest, with the whole share of a guest and no more.
    await lab.advance(60_000);
    let back = await host.reconnect();
    let outcome = await flood(back, STATE, 100);
    expect(outcome).toBe('open');
    expect((await uses(0)).entries).toBe(2);
    await lab.evict(room);
    expect((await uses(0)).used).toBeGreaterThan(100);
    back = await back.reconnect();
    for (let round = 0; round < 12 && outcome === 'open'; round++) {
      await lab.advance(60_000);
      outcome = await flood(back, STATE, 100);
    }
    expect(outcome).toBe(4008);
    expect(back.frames.findLast(({ type }) => type === 'error')).toMatchObject({
      code: 'quota',
      reason: 'seat',
    });
    // The new owner has no share to use up, although it was a guest before.
    const before = await uses(1);
    expect(
      await rowsOf(async () => {
        expect(await flood(others[0]!, STATE, 50)).toBe('open');
      }),
    ).toBe(0);
    expect(await uses(1)).toEqual(before);
  });

  test('leaving and joining again does not renew the share for free', async () => {
    const { room, secret, seats } = await lab.table(3);
    const again = (invite: string) =>
      lab.post('/v1/join', { room, secret: invite, ...guest().body });
    for (let used = 90; used < SEAT_SHARE; used += 90) {
      await lab.advance(60_000);
      expect(await flood(seats[1]!, STATE, 90)).toBe('open');
    }
    seats[1]!.send({ type: 'leave' });
    await seats[1]!.closed;
    // It used most of its share, so the link lets few others in until there is a new one.
    const statuses = [];
    for (let index = 0; index < 3; index++) {
      const { status, body } = await again(secret);
      statuses.push(status);
      if (status !== 200) break;
      const client = await lab.connect(room, body.ticket);
      client.send({ type: 'leave' });
      await client.closed;
    }
    expect(statuses.at(-1)).toBe(403);
    const { secret: fresh } = await seats[0]!.ask({ type: 'rotate' }, 'invite');
    expect((await again(fresh)).status).toBe(200);
  });

  test('a kick and a leave work when nothing is left', async () => {
    // A room lives for 12 hours, so it has to be created shortly before the new day.
    await lab.advance(86_400_000 - (lab.now() % 86_400_000) - 60_000);
    const { room, seats } = await lab.table(3);
    const [host, hostile, other] = seats as [Client, Client, Client];
    await lab.advance(86_400_000 - (lab.now() % 86_400_000)); // a block for a new day is due
    await lab.set({ budgetDown: true });
    try {
      expect(await other.refusal(STATE)).toBe('quota');
      host.send({ type: 'kick', seat: hostile.seat });
      expect((await hostile.closed).code).toBe(4003);
      other.send({ type: 'leave' });
      expect((await other.closed).code).toBe(1000);
      host.send({ type: 'leave' });
      expect((await host.closed).code).toBe(1000);
      expect((await lab.room(room)).rows).toEqual([]);
    } finally {
      await lab.set({ budgetDown: false });
    }
  });
});
