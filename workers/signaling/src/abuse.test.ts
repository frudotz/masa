import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import {
  consentOf,
  hashOf,
  openingOf,
  ORIGIN,
  startLab,
  token,
} from '../test/lab';
import type { Client, Lab, Mutation } from '../test/lab';
import { rawSocket } from '../test/raw';
import type { Raw } from '../test/raw';
import { askRemoval, frameTo, guest, lose, seen } from '../test/rules';
import { COST, networkLimit } from './ledger';
import { OPEN_KNOCKS, ROOM_BLOCKS, ROOM_LEASES, STRIKES } from './limits';
import { canConsent, newMatch } from './match';

/** What one hostile guest, visitor or address can do. Findings of the P-03 review. */
const DAY = 86_400_000;
const STATE = { type: 'state', match: null };

async function inLab(
  run: (lab: Lab) => Promise<void>,
  options: Parameters<typeof startLab>[0] = {},
) {
  const lab = await startLab(options);
  try {
    await run(lab);
  } finally {
    await lab.stop();
  }
}
const ledgerOf = async (lab: Lab) =>
  JSON.parse((await lab.budget()).rows[0]!) as {
    day: number;
    rooms: { rows: number };
    relay: { rows: number };
  };
const blocksOf = async (lab: Lab) =>
  (await ledgerOf(lab)).rooms.rows / COST.rooms.rows;
const allowanceOf = async (lab: Lab, room: string) =>
  JSON.parse((await lab.room(room)).rows[0]!).allowance as {
    requests: number;
    rows: number;
  };
const beforeMidnight = (lab: Lab) =>
  lab.advance(DAY - (lab.now() % DAY) - 60_000);
const relayed = (seat: Client) =>
  seat.frames.filter(({ type }) => type === 'relay').length;
/** Sends without passing the rate of a socket. False when the socket was closed. */
async function pour(
  lab: Lab,
  seat: Client,
  message: object | string | Uint8Array<ArrayBuffer>,
  count: number,
  answers: () => number = () => seat.frames.length,
) {
  let open = true;
  void seat.closed.then(() => (open = false));
  for (let sent = 0; sent < count && open; sent += 50) {
    await lab.advance(30_000);
    const before = answers();
    for (let index = 0; index < 50; index++) seat.send(message);
    for (let tries = 0; open && answers() < before + 50; tries++) {
      if (tries > 1_000) throw new Error('No answers');
      await new Promise((resolve) => setTimeout(resolve, 2));
    }
  }
  return open;
}

describe('one room cannot use up the day', () => {
  test('valid messages buy a limited number of blocks, then the sender is closed', () =>
    inLab(async (lab) => {
      // Keep the simulated traffic within one UTC quota day.
      await lab.advance(DAY - (lab.now() % DAY));
      const { room, seats } = await lab.table(2);
      // The owner, because a guest is stopped earlier by its share.
      const open = await pour(lab, seats[0]!, STATE, 240 * (ROOM_BLOCKS + 2));
      expect(await blocksOf(lab)).toBe(ROOM_BLOCKS);
      expect(open).toBe(false);
      expect((await seats[0]!.closed).code).toBe(4008);
      expect(
        seats[0]!.frames.findLast(({ type }) => type === 'error'),
      ).toMatchObject({ code: 'quota', lane: 'room', reason: 'room' });
      const { status, body } = await lab.post('/v1/resume', {
        room,
        current: seats[0]!.resume,
        next: hashOf(token()),
      });
      expect(status).toBe(503);
      expect(body).toMatchObject({ error: 'quota', reason: 'room' });
      expect(body.resetAt).toBeGreaterThan(lab.now());
      expect((await lab.create()).status).toBe(200);
    }));

  test(
    'relay leases of one room are limited too',
    () =>
      inLab(
        async (lab) => {
          const { seats } = await lab.table(2);
          const [host, sender] = seats as [Client, Client];
          await lab.advance(DAY - (lab.now() % DAY));
          const frames = 300 * ROOM_LEASES;
          await pour(lab, sender, frameTo(0), frames, () => relayed(host));
          await lab.advance(60_000);
          expect(await sender.ask(frameTo(0), 'error')).toMatchObject({
            code: 'quota',
            lane: 'relay',
            reason: 'room',
          });
          expect(relayed(host)).toBe(frames);
          expect((await ledgerOf(lab)).relay.rows).toBe(
            ROOM_LEASES * COST.relay.rows,
          );
        },
        { vars: { ACCOUNT_SHARE: '1' } },
      ),
    60_000,
  );

  test('junk closes the sender soon, and a new connection does not start at zero', () =>
    inLab(async (lab) => {
      const { room, seats } = await lab.table(2);
      for (let index = 0; index <= STRIKES.limit; index++) seats[1]!.send('x');
      expect((await seats[1]!.closed).code).toBe(4008);
      const back = await seats[1]!.reconnect();
      back.send('x');
      expect((await back.closed).code).toBe(4008);
      // Not even if nobody is connected and the object leaves memory.
      seats[0]!.drop();
      await lab.gone(room);
      await lab.evict(room);
      const again = await back.reconnect();
      again.send('x');
      expect((await again.closed).code).toBe(4008);
      await lab.advance(STRIKES.ms);
      const later = await again.reconnect();
      expect(await later.refusal('x')).toBe('format');
      expect(await later.refusal('x')).toBe('format');
    }));

  test('parallel requests reserve one block', () =>
    inLab(
      async (lab) => {
        await beforeMidnight(lab);
        const { room, secret } = await lab.table(2);
        await lab.advance(120_000);
        const { body } = guest();
        await Promise.all(
          Array.from({ length: 8 }, () =>
            lab.post('/v1/join', { room, secret, ...body }),
          ),
        );
        expect(await blocksOf(lab)).toBe(1);
      },
      {
        mutations: [
          {
            file: 'budget.ts',
            find: '  reserve(kind: Kind, network: number, entry?: CodeEntry): Reservation {',
            replace:
              '  async reserve(kind: Kind, network: number, entry?: CodeEntry): Promise<Reservation> { await new Promise((r) => setTimeout(r, 25));',
          },
        ],
      },
    ));

  test('a resume that comes too often reserves nothing', () =>
    inLab(async (lab) => {
      await beforeMidnight(lab);
      const { body, resume } = await lab.create();
      let current = resume;
      const again = async () => {
        const next = token();
        const { status } = await lab.post('/v1/resume', {
          room: body.room,
          current,
          next: hashOf(next),
        });
        if (status === 200) current = next;
        return status;
      };
      for (let index = 0; index < 10; index++) expect(await again()).toBe(200);
      const { day } = await ledgerOf(lab);
      await lab.advance(120_000);
      expect(await again()).toBe(429);
      expect((await ledgerOf(lab)).day).toBe(day);
    }));

  test('a repeated join is limited like a resume', () =>
    inLab(async (lab) => {
      const { room, secret } = (await lab.create()).body;
      const { body } = guest();
      const statuses = [];
      for (let index = 0; index < 12; index++)
        statuses.push(
          (await lab.post('/v1/join', { room, secret, ...body })).status,
        );
      expect(statuses.slice(0, 11).every((status) => status === 200)).toBe(
        true,
      );
      expect(statuses[11]).toBe(429);
    }));
});

describe('addresses', () => {
  test('a short IPv6 address belongs to its /64', () =>
    inLab(async (lab) => {
      const create = async (address: string) =>
        (
          await lab.post('/v1/create', guest().body, {
            'CF-Connecting-IP': address,
          })
        ).status;
      for (const address of [
        '2001:db8::1',
        '2001:db8::2:3',
        '2001:0DB8:0:0::4',
        '2001:db8:0:0:5:6:7:8',
        '2001:db8::',
      ])
        expect(await create(address)).toBe(200);
      expect(await create('2001:db8::9')).toBe(429);
      expect(await create('2001:db8:0:1::9')).toBe(200);
    }));

  test('one network cannot take the rooms of a day', () =>
    inLab(
      async (lab) => {
        const create = (address: string) =>
          lab.post('/v1/create', guest().body, { 'CF-Connecting-IP': address });
        const most = networkLimit('room', 0.5);
        expect(most).toBe(45);
        for (let index = 0; index < most; index++)
          // Another /64 each time, as one customer with a /48 can do.
          expect((await create(`2001:db8:7:${index.toString(16)}::1`)).status) //
            .toBe(200);
        const { status, body } = await create('2001:db8:7:ffff::1');
        expect(status).toBe(503);
        expect(body).toMatchObject({ error: 'quota', reason: 'daily' });
        // One of 64 others shares the group. Never all five.
        const others = await Promise.all(
          [1, 2, 3, 4, 5].map((last) => create(`192.0.2.${last}`)),
        );
        expect(others.map((reply) => reply.status)).toContain(200);
        // What is kept names no address: a few counters, each for many networks.
        expect((await lab.budget()).rows[0]).not.toContain('2001');
        await lab.advance(DAY);
        expect((await create('2001:db8:7::1')).status).toBe(200);
      },
      { rate: 10_000 },
    ));

  test('all ways into a room share one limit', () =>
    inLab(async (lab) => {
      const headers = { 'CF-Connecting-IP': '192.0.2.1' };
      const room = 'A'.repeat(24);
      const secret = 'A'.repeat(22);
      const statuses = [];
      for (let index = 0; index < 15; index++)
        statuses.push(
          (
            await lab.post(
              '/v1/join',
              { room, secret, ...guest().body },
              headers,
            )
          ).status,
          (await lab.upgrade(room, secret, headers)).status,
        );
      expect(new Set(statuses)).toEqual(new Set([403]));
      expect((await lab.upgrade(room, secret, headers)).status).toBe(429);
    }));

  test('an unknown code calls no room', () =>
    inLab(async (lab) => {
      await lab.create();
      await lab.counts();
      const { status } = await lab.post('/v1/join', {
        code: 'AAAAAAAA',
        ...guest().body,
      });
      expect(status).toBe(403);
      expect(await lab.counts()).toMatchObject({
        requests: 0,
        budgetRequests: 1,
        rows: 0,
      });
    }));

  test('spaces in ALLOWED_ORIGINS are ignored, and an empty Origin never fits', () =>
    inLab(
      async (lab) => {
        const create = async (Origin: string) =>
          (await lab.post('/v1/create', guest().body, { Origin })).status;
        expect(await create('https://a.test')).toBe(200);
        expect(await create('https://b.test')).toBe(200);
        expect(await create('')).toBe(403);
      },
      { vars: { ALLOWED_ORIGINS: 'https://a.test, https://b.test ,' } },
    ));
});

describe('codes and knocks', () => {
  test('a room counts what its codes cost', () =>
    inLab(async (lab) => {
      await lab.create();
      await lab.counts();
      const { body, resume } = await lab.create();
      const host = await lab.connect(body.room, body.ticket, resume);
      const visit = (code: string | null) =>
        lab.post('/v1/join', { code, ...guest().body });
      await visit(body.code);
      for (let index = 0; index < 3; index++) {
        await visit((await host.ask({ type: 'rotate' }, 'invite')).code);
      }
      const counts = await lab.counts();
      const own = await allowanceOf(lab, body.room);
      expect(own.rows).toBeGreaterThanOrEqual(counts.rows + counts.budgetRows);
      // One Budget call at creation is part of the block, the others are counted.
      expect(own.requests).toBeGreaterThanOrEqual(
        counts.requests + counts.budgetRequests - 1,
      );
    }));

  test('an owner cannot rotate without end, but can always kick', () =>
    inLab(async (lab) => {
      const { seats } = await lab.table(2);
      for (let index = 0; index < 5; index++)
        await seats[0]!.ask({ type: 'rotate' }, 'invite');
      expect(await seats[0]!.refusal({ type: 'rotate' })).toBe('rate');
      await seats[0]!.ask({ type: 'kick', seat: 1 }, 'invite');
      await lab.advance(10 * 60_000);
      await seats[0]!.ask({ type: 'rotate' }, 'invite');
    }));

  test('a dropped knock keeps its place until its time is over', () =>
    inLab(async (lab) => {
      const { room, code, seats } = await lab.table(2);
      const knock = () => lab.post('/v1/join', { code, ...guest().body });
      for (let index = 0; index < OPEN_KNOCKS; index++) {
        const { webSocket } = await lab.upgrade(
          room,
          (await knock()).body.ticket,
        );
        webSocket!.accept();
        await seats[0]!.until((view) => view.knocks?.length === 1);
        webSocket!.close(1000);
        await seats[0]!.until((view) => view.knocks?.length === 0);
      }
      expect((await knock()).status).toBe(403);
      await lab.advance(60_000);
      expect((await knock()).status).toBe(200);
    }));

  test('one knock gets three tickets', () =>
    inLab(async (lab) => {
      const { code } = await lab.table(2);
      const { body } = guest();
      const statuses = [];
      for (let index = 0; index < 4; index++)
        statuses.push((await lab.post('/v1/join', { code, ...body })).status);
      expect(statuses).toEqual([200, 200, 200, 403]);
    }));
});

const slowRoster: Mutation = {
  file: 'room.ts',
  find: "    const roster = await this.sign({ kind: 'ROSTER', room: state.id, members });",
  replace: `    await new Promise((r) => setTimeout(r, 20));
    const roster = await this.sign({ kind: 'ROSTER', room: state.id, members });`,
};

describe('seats', () => {
  test('a kicked seat finds the link, the code and its knock dead at once', () =>
    inLab(
      async (lab) => {
        const { room, secret, code, seats } = await lab.table(3);
        const waiting = await lab.post('/v1/join', { code, ...guest().body });
        const attempts = seats[1]!.closed.then(() =>
          Promise.all([
            lab.post('/v1/join', { room, secret, ...guest().body }),
            lab.post('/v1/join', { code, ...guest().body }),
            lab.upgrade(room, waiting.body.ticket),
          ]),
        );
        const invite = await seats[0]!.ask({ type: 'kick', seat: 1 }, 'invite');
        expect((await attempts).map(({ status }) => status)).toEqual([
          403, 403, 403,
        ]);
        const joined = await lab.post('/v1/join', {
          room,
          secret: invite.secret,
          ...guest().body,
        });
        expect(joined.status).toBe(200);
      },
      { mutations: [slowRoster] },
    ));

  test('nothing that a kicked player or a refused visitor prepared works later', () =>
    inLab(async (lab) => {
      const { room, secret, code, seats } = await lab.table(3);
      const statusOf = async (reply: Promise<{ status: number }>) =>
        (await reply).status;
      const resume = (current: string) =>
        lab.post('/v1/resume', { room, current, next: hashOf(token()) });
      const current = token();
      const spare = await lab.post('/v1/resume', {
        room,
        current: seats[2]!.resume,
        next: hashOf(current),
      });
      const invite = await seats[0]!.ask({ type: 'kick', seat: 2 }, 'invite');
      const again = { name: 'Again', resume: hashOf(current) };
      for (const attempt of [
        lab.upgrade(room, spare.body.ticket),
        resume(seats[2]!.resume),
        resume(current),
        lab.post('/v1/join', { room, secret, ...again }),
        lab.post('/v1/join', { code, ...again }),
      ])
        expect(await statusOf(attempt)).toBe(403);

      const { resume: own, body } = guest('Visitor');
      const knock = () => lab.post('/v1/join', { code: invite.code, ...body });
      const first = await knock();
      const visitor = await lab.connect(room, first.body.ticket, own);
      const second = await knock();
      const { knocks } = await seats[0]!.until((v) => v.knocks?.length === 1);
      const id = knocks![0]!.id;
      seats[0]!.send({ type: 'admit', knock: id, accept: false });
      expect((await visitor.closed).code).toBe(4003);
      expect(await statusOf(lab.upgrade(room, second.body.ticket))).toBe(403);
      expect(await statusOf(resume(own))).toBe(403);
      expect(
        await seats[0]!.refusal({ type: 'admit', knock: id, accept: true }),
      ).toBe('refused');
      expect(seats[0]!.view.seats).toHaveLength(2);
    }));

  test('one hostile seat cannot close the way back of another', () =>
    inLab(async (lab) => {
      const { room, seats } = await lab.match(4);
      const [host, victim, hostile, third] = seats as [
        Client,
        Client,
        Client,
        Client,
      ];
      const asked = ({ view }: Client) =>
        (view.match.away[0] as { asked?: number[] } | undefined)?.asked;
      const missing = async () => {
        hostile.send({ type: 'missing', seat: 1 });
        await seen(seats, ({ view }) => view.match.away.length === 1);
        await lab.advance(30_000);
      };
      const remove = { type: 'remove', seat: 1 };
      await missing();
      hostile.send(remove);
      hostile.send(remove);
      await seen(seats, (seat) => asked(seat)?.join() === '2');
      host.send(remove);
      await seen(seats, (seat) => asked(seat)?.join() === '0,2');
      expect(host.view.match.removal).toBeNull();
      // The requests survive hibernation, and a return clears them.
      await lab.evict(room);
      victim.send({ type: 'return' });
      await seen(seats, ({ view }) => view.match.away.length === 0);
      await missing();
      third.send(remove);
      await seen(seats, (seat) => asked(seat)?.join() === '3');
      // A request is lost with its socket, and the client asks again.
      const back = await third.reconnect();
      const now = [host, victim, hostile, back];
      await seen(now, (seat) => asked(seat)?.join() === '');
      await lab.counts();
      hostile.send(remove);
      await seen(now, (seat) => asked(seat)?.join() === '2');
      host.send(remove);
      await seen(now, (seat) => asked(seat)?.join() === '0,2');
      expect((await lab.counts()).rows).toBe(0);
      await lab.evict(room);
      back.send(remove);
      await seen(now, ({ view }) => view.match.removal?.seat === 1);
      expect(await victim.outcome({ type: 'return' })).toBe('removed');
      // Asking once more is no fault and does not start the 30 s again.
      const { since } = host.view.match.removal!;
      expect(await host.outcome(remove)).toBe('accepted');
      expect(host.view.match.removal!.since).toBe(since);
    }));

  test('the opening of an epoch gives the rights to a seat that is still here', () =>
    inLab(async (lab) => {
      const { seats, start } = await lab.match(4);
      const others = await lose(lab, seats, seats[0]!);
      await askRemoval(others, 0);
      for (const seat of others) seat.wire(await consentOf(seat, 0, start.tip));
      const grant = await others[0]!.when(() => others[0]!.grants()[0]);
      const base = await openingOf(others, grant, start.tip);
      others[0]!.send({ type: 'leave' });
      const left = others.slice(1);
      await seen(left, ({ view }) =>
        view.seats.every(({ seat }) => seat !== 1),
      );
      left[0]!.wire(base);
      await seen(left, ({ view }) => view.match.epoch?.open === true);
      expect(left[0]!.view.owner).toBe(2);
    }));

  test('a consent for another START does not count', () => {
    const match = {
      ...newMatch('A'),
      start: {
        wire: '',
        hash: 'a',
        information: 'open' as const,
        players: [0, 1, 2],
      },
      epoch: { number: 1, members: [0, 1, 2], authority: 0, opening: 'a' },
      removal: { seat: 2, since: 0, consents: [] },
    };
    const consent = {
      kind: 'CONSENT' as const,
      room: 'A',
      start: 'a',
      epoch: 1,
      seat: 0,
      removed: 2,
      tip: { revision: 0, hash: 'a' },
    };
    expect(canConsent(match, consent)).toBe(true);
    expect(canConsent(match, { ...consent, start: 'b' })).toBe(false);
  });

  test('a relay key that is no point on the curve is refused', () =>
    inLab(async (lab) => {
      const { seats } = await lab.table(2);
      const { signingKey } = seats[0]!.roster!.body.members[1]!;
      const bad = {
        type: 'register',
        signingKey,
        relayKey: '04' + '1'.repeat(128),
      };
      expect(await seats[1]!.refusal(bad)).toBe('format');
    }));

  test('minus zero is no seat, so it cannot hold back a GRANT', () =>
    inLab(async (lab) => {
      const { seats } = await lab.match(3);
      const others = await lose(lab, seats, seats[0]!);
      others[0]!.send({ type: 'remove', seat: 0 });
      expect(await others[1]!.refusal('{"type":"remove","seat":-0}')).toBe(
        'format',
      );
      others[1]!.send({ type: 'remove', seat: 0 });
      await seen(others, ({ view }) => view.match.removal?.seat === 0);
    }));

  test('a name has something to see and nothing hidden', () =>
    inLab(async (lab) => {
      const status = async (name: string) => (await lab.create(name)).status;
      for (const name of [
        '\u3164',
        '\u2800',
        '\u115f',
        '\u200d',
        '\ufe0f',
        '\u0301',
        'Ali\u00ad',
        'Ali\u061c',
        'Ali\u034f',
        'Ali\u180e',
        '\ufff9Ali',
      ])
        expect(await status(name), JSON.stringify(name)).toBe(400);
      for (const name of ['Ayşe', 'İğ', '👩‍👩‍👧', '❤️', '7', '-_-', 'محمد', 'नमस्ते'])
        expect(await status(name), name).toBe(200);
    }));

  test('a seat that did not register gets no relay lease', () =>
    inLab(async (lab) => {
      const { room, seats } = await lab.table(2);
      const next = token();
      const { body } = await lab.post('/v1/resume', {
        room,
        current: seats[1]!.resume,
        next: hashOf(next),
      });
      const silent = await lab.connect(room, body.ticket, next);
      expect(await silent.refusal(frameTo(0))).toBe('refused');
      expect((await ledgerOf(lab)).relay.rows).toBe(0);
    }));

  test(
    'a renewal is still a renewal after everybody was gone',
    () =>
      inLab(
        async (lab) => {
          const running = await lab.match(2);
          const [host, other] = running.seats as [Client, Client];
          other.send(frameTo(0));
          await host.when(() => relayed(host) === 1);
          const filler = await lab.table(2);
          const [target, sender] = filler.seats as [Client, Client];
          await pour(lab, sender, frameTo(0), 13 * 300, () => relayed(target));
          for (const seat of [host, other]) seat.drop();
          await lab.gone(running.room);
          await lab.evict(running.room);
          const back = [
            await host.reconnect(),
            await other.reconnect(),
          ] as const;
          await back[1].when(() =>
            back[1].roster?.body.members.every((m) => m.relayKey !== null),
          );
          // The credit of the first lease is kept, so use it up before.
          await pour(lab, back[1], frameTo(0), 350, () => relayed(back[0]));
          expect(relayed(back[0])).toBe(350);
        },
        { vars: { ACCOUNT_SHARE: '0.01' } },
      ),
    30_000,
  );
});

describe('sockets that do not close', () => {
  const vars = { ALLOWED_ORIGINS: ORIGIN };
  const pause = (ms: number) =>
    new Promise((resolve) => setTimeout(resolve, ms));
  /** Sends in steps, so that a client that is cut off can notice it. */
  async function flood(lab: Lab, raw: Raw, count: number) {
    await lab.counts();
    for (let sent = 0; sent < count && !raw.ended(); sent += 50) {
      await raw.send('x', 50);
      await pause(5);
    }
    return (await lab.counts()).messages;
  }

  test('a seat that goes on after its close loses the seat and the connection', () =>
    inLab(
      async (lab) => {
        const { room, secret, seats } = await lab.table(2);
        const { resume, body } = guest();
        const joined = await lab.post('/v1/join', { room, secret, ...body });
        const raw = await rawSocket(lab, room, joined.body.ticket);
        await seats[0]!.until((view) => view.seats.length === 3);
        expect(await flood(lab, raw, 3_000)).toBeLessThan(500);
        await expect.poll(raw.ended).toBe(true);
        // The others are cut off with it once, and their seats are still there.
        for (const seat of seats) expect((await seat.closed).code).toBe(1006);
        const back = await seats[0]!.reconnect();
        expect(back.view.seats.map(({ seat }) => seat)).toEqual([0, 1]);
        expect(back.view.owner).toBe(0);
        const { status } = await lab.post('/v1/resume', {
          room,
          current: resume,
          next: hashOf(token()),
        });
        expect(status).toBe(403);
      },
      { vars },
    ));

  test('hibernation does not start the count again', () =>
    inLab(
      async (lab) => {
        const { room, secret } = await lab.table(2);
        const joined = await lab.post('/v1/join', {
          room,
          secret,
          ...guest().body,
        });
        const raw = await rawSocket(lab, room, joined.body.ticket);
        let messages = 0;
        for (let round = 0; round < 10 && !raw.ended(); round++) {
          messages += await flood(lab, raw, 100);
          if (!raw.ended()) await lab.evict(room);
        }
        expect(raw.ended()).toBe(true);
        expect(messages).toBeLessThan(500);
      },
      { vars },
    ));

  test('an owner alone ends the room with it', () =>
    inLab(
      async (lab) => {
        const { room, ticket } = (await lab.create()).body;
        const raw = await rawSocket(lab, room, ticket);
        expect(await flood(lab, raw, 3_000)).toBeLessThan(500);
        await expect.poll(raw.ended).toBe(true);
        expect(await lab.room(room)).toEqual({
          rows: [],
          attachments: [],
          alarm: null,
        });
      },
      { vars },
    ));

  test('knocks can do this twice, then their invite is used up', () =>
    inLab(
      async (lab) => {
        const { room, code } = await lab.table(2);
        let floods = 0;
        for (; floods < 10; floods++) {
          const { status, body } = await lab.post('/v1/join', {
            code,
            ...guest().body,
          });
          if (status !== 200) break;
          const raw = await rawSocket(lab, room, body.ticket);
          expect(await flood(lab, raw, 3_000)).toBeLessThan(400);
          await expect.poll(raw.ended).toBe(true);
          await lab.advance(60_000);
        }
        expect(floods).toBe(2);
      },
      { vars },
    ));

  test('a kicked player cannot harm who sits there next', () =>
    inLab(
      async (lab) => {
        const { room, secret, seats } = await lab.table(2);
        const joined = await lab.post('/v1/join', {
          room,
          secret,
          ...guest().body,
        });
        const raw = await rawSocket(lab, room, joined.body.ticket);
        await seats[0]!.until((view) => view.seats[2]?.online === true);
        const invite = await seats[0]!.ask({ type: 'kick', seat: 2 }, 'invite');
        const { resume, body } = guest('Next');
        const next = await lab.post('/v1/join', {
          room,
          secret: invite.secret,
          ...body,
        });
        const seat = await lab.connect(room, next.body.ticket, resume);
        await seat.register();
        await flood(lab, raw, 3_000);
        await expect.poll(raw.ended).toBe(true);
        const back = await seat.reconnect();
        expect(back.view.seats.map(({ name }) => name)).toEqual([
          'Host',
          'Guest 1',
          'Next',
        ]);
      },
      { vars },
    ));

  test('messages that were on their way at the close are no flood', () =>
    inLab(
      async (lab) => {
        const { room, secret, seats } = await lab.table(2);
        const joined = await lab.post('/v1/join', {
          room,
          secret,
          ...guest().body,
        });
        const raw = await rawSocket(lab, room, joined.body.ticket);
        await seats[0]!.until((view) => view.seats[2]?.online === true);
        await seats[0]!.ask({ type: 'kick', seat: 2 }, 'invite');
        // On a slow computer the last ones arrive after the first count.
        let arrived = await flood(lab, raw, 100);
        await expect
          .poll(async () => (arrived += (await lab.counts()).messages))
          .toBe(100);
        expect(raw.ended()).toBe(false);
        expect(seats[0]!.view.seats).toHaveLength(2);
        raw.destroy();
      },
      { vars },
    ));
});

describe('sockets that throw', () => {
  test('a broadcast reaches the others', () =>
    inLab(
      async (lab) => {
        const { seats } = await lab.table(3);
        seats[0]!.send({ type: 'lock', locked: true });
        await seen(seats.slice(1), ({ view }) => view.locked);
      },
      {
        mutations: [
          {
            file: 'room.ts',
            find: 'link.socket.send(',
            replace:
              'if (link.seat === 0 && this.state?.locked) throw new Error("reset");\n    link.socket.send(',
          },
        ],
      },
    ));

  test('the room is still deleted', () =>
    inLab(
      async (lab) => {
        const { room } = await lab.table(2);
        await lab.advance(12 * 3_600_000);
        await lab.alarm(room);
        await expect.poll(async () => (await lab.room(room)).rows).toEqual([]);
      },
      {
        mutations: [
          {
            file: 'room.ts',
            find: 'socket.close(code, reason)',
            replace: '{ throw new Error("reset"); }',
          },
        ],
      },
    ));
});

test('a wrong share at the very first use does not close the day', async () => {
  const persist = mkdtempSync(join(tmpdir(), 'masa-share-'));
  try {
    for (const ACCOUNT_SHARE of ['', '0.0001'])
      await inLab(
        async (lab) => expect((await lab.create()).status).toBe(503),
        { persist, vars: { ACCOUNT_SHARE } },
      );
    await inLab(async (lab) => expect((await lab.create()).status).toBe(200), {
      persist,
    });
  } finally {
    rmSync(persist, { recursive: true, force: true });
  }
});
