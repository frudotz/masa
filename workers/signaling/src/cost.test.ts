import { execFileSync } from 'node:child_process';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { agree, consentOf, openingOf, startLab } from '../test/lab';
import type { Client, Counts, Lab } from '../test/lab';
import { askRemoval, frameTo, guest, lose, seen } from '../test/rules';
import { COST, LEASE_FRAMES } from './ledger';

/**
 * Counts what one room and one match cost, on local workerd. The numbers in
 * docs/research/P-03-room-service.md and experiments/r06-cost/model.mjs come from here:
 * MEASURE=1 corepack pnpm vitest run workers/signaling/src/cost.test.ts
 */
let lab: Lab;
beforeAll(async () => {
  lab = await startLab();
});
afterAll(() => lab.stop());

type Cost = {
  worker: number;
  doRequests: number;
  rows: number;
  /** Time between sending something and seeing its last effect, added up. */
  busyMs: number;
};
const table: Record<string, Cost> = {};

/** DO requests: calls, alarms and Budget calls count 1, incoming socket messages 1/20. */
const costOf = (counts: Counts, busyMs: number): Cost => ({
  worker: counts.worker,
  doRequests:
    counts.requests +
    counts.budgetRequests +
    counts.alarms +
    counts.messages / 20,
  rows: counts.rows + counts.budgetRows,
  busyMs: Math.round(busyMs * 10) / 10,
});
async function measure(name: string, run: () => Promise<void>): Promise<Cost> {
  await lab.counts();
  const start = performance.now();
  await run();
  const cost = costOf(await lab.counts(), performance.now() - start);
  table[name] = cost;
  return cost;
}

/** One description each way, and 15 candidates per side in one message. */
async function negotiate(host: Client, other: Client): Promise<void> {
  const candidate = {
    candidate: 'candidate:1 1 udp 1 192.0.2.1 1 typ host',
    sdpMid: '0',
    sdpMLineIndex: 0,
  };
  const candidates = Array.from({ length: 15 }, () => candidate);
  const from = [host.frames.length, other.frames.length];
  for (const [sender, to, kind] of [
    [host, other.seat, 'offer'],
    [other, host.seat, 'answer'],
  ] as const) {
    sender.send({ type: 'description', to, kind, sdp: 'v=0' });
    sender.send({ type: 'candidates', to, candidates });
  }
  await Promise.all(
    [host, other].map((seat, index) =>
      seat.when(
        () =>
          seat.frames
            .slice(from[index])
            .filter(({ type }) => type === 'candidates').length > 0,
      ),
    ),
  );
}

test.each([2, 3, 4, 5, 6])('a room with %i seats', async (size) => {
  // The first room of a day also creates tables or removes old codes. Keep that out.
  await lab.create();
  await lab.advance(86_400_000);
  await lab.create();
  let seats: Client[] = [];
  let room = '';
  const total = { worker: 0, doRequests: 0, rows: 0, busyMs: 0 };
  const step = async (name: string, run: () => Promise<void>) => {
    const cost = await measure(`${size} seats: ${name}`, run);
    for (const key of Object.keys(total) as (keyof Cost)[])
      total[key] += cost[key];
  };

  await step('create, join, register, connect', async () => {
    const made = await lab.table(size);
    ({ seats, room } = made);
    for (const other of seats.slice(1)) await negotiate(seats[0]!, other);
  });
  let start!: Awaited<ReturnType<typeof agreed>>;
  await step('START', async () => {
    start = await agreed(seats);
  });
  await step('one signaling resume and one page reload', async () => {
    for (let round = 0; round < 2; round++) {
      seats[1]!.drop();
      await seats[0]!.until((view) => !view.seats[1]!.online);
      seats[1] = await seats[1]!.reconnect();
      await negotiate(seats[0]!, seats[1]!);
    }
  });
  if (size > 2)
    await step('one change of members', async () => {
      const [host] = seats;
      seats = await lose(lab, seats, host!);
      await askRemoval(seats, 0);
      for (const seat of seats) seat.wire(await consentOf(seat, 0, start.tip));
      await seen(seats, (seat) => seat.grants().length > 0);
      for (const other of seats.slice(1)) await negotiate(seats[0]!, other);
      const grant = seats[0]!.grants()[0]!;
      seats[0]!.wire(await openingOf(seats, grant, start.tip));
      await seen(seats, ({ view }) => view.match.epoch?.open === true);
    });
  // The room's own count decides when it needs another block. It must not be too low.
  const own = JSON.parse((await lab.room(room)).rows[0]!).allowance;
  expect(own.rows).toBeGreaterThanOrEqual(total.rows);
  expect(own.requests).toBe(total.worker);
  await step('end: alarms and deletion', async () => {
    await lab.advance(30 * 60_000);
    await lab.alarm(room);
    for (const seat of seats) seat.drop();
    await lab.gone(room);
    await lab.advance(30 * 60_000);
    await lab.alarm(room);
    await expect.poll(async () => (await lab.room(room)).rows).toEqual([]);
  });
  for (const key of Object.keys(total) as (keyof Cost)[])
    total[key] = Math.round(total[key] * 100) / 100;
  table[`${size} seats: TOTAL`] = total;
  // The ledger charges the worst case. A whole normal room has to stay well inside it.
  expect(total.worker).toBeLessThanOrEqual(COST.rooms.workerRequests / 2);
  expect(total.doRequests).toBeLessThanOrEqual(COST.rooms.requests / 2);
  expect(total.rows).toBeLessThanOrEqual(COST.rooms.rows / 2);
  expect(total.busyMs).toBeLessThan(COST.rooms.activeMs);
});

async function agreed(seats: readonly Client[]) {
  const start = await agree(seats);
  seats[0]!.wire(start.certificate);
  await seen(seats, ({ view }) => view.match.start === start.hash);
  return start;
}

test('hibernation preserves the rows charged for cleanup alarms', async () => {
  await lab.create(); // Exclude first-use ledger setup.
  const lifecycle = async (evict: boolean) => {
    await lab.counts();
    const { body, resume } = await lab.create();
    const { room } = body;
    if (evict) await lab.evict(room);
    const host = await lab.connect(room, body.ticket, resume);
    await host.until(() => true);
    await lab.advance(30 * 60_000);
    await lab.alarm(room);
    await expect
      .poll(async () => (await lab.room(room)).alarm)
      .toBeGreaterThan(lab.now() + 60 * 60_000);
    if (evict) await lab.evict(room);
    host.drop();
    await lab.gone(room);
    await expect
      .poll(async () => (await lab.room(room)).alarm)
      .toBeLessThan(lab.now() + 60 * 60_000);
    if (evict) await lab.evict(room);
    const back = await host.reconnect();
    back.send({ type: 'lock', locked: true });
    await back.until((view) => view.locked);
    const rows = JSON.parse((await lab.room(room)).rows[0]!).allowance.rows;
    const measured = await lab.counts();
    expect(rows).toBeGreaterThanOrEqual(measured.rows + measured.budgetRows);
    back.drop();
    await lab.gone(room);
    return rows;
  };
  const warm = await lifecycle(false);
  expect(await lifecycle(true)).toBe(warm);
});

test('joining by code instead of by link', async () => {
  const { body } = await lab.create();
  const host = await lab.connect(body.room, body.ticket);
  const { resume, body: proof } = guest();
  const cost = await measure('1 guest by code, accepted', async () => {
    const knock = await lab.post('/v1/join', { code: body.code, ...proof });
    const connecting = lab.connect(body.room, knock.body.ticket, resume);
    const { knocks } = await host.until((view) => !!view.knocks?.length);
    host.send({ type: 'admit', knock: knocks![0]!.id, accept: true });
    await host.until((view) => view.seats.length === 2);
    await connecting;
  });
  // Two requests, like a link. ADR-0004's polling would add up to 20 more.
  expect(cost.worker).toBe(2);
});

test('what an attacker can cause with one action', async () => {
  const { room, secret, code, seats } = await lab.table(2);
  const action = (name: string, run: () => Promise<unknown>) =>
    measure('attacker: ' + name, async () => void (await run()));
  const { body: proof } = guest();
  await action('create', () => lab.create());
  await action('wrong code', () =>
    lab.post('/v1/join', { code: 'AAAAAAAA', ...proof }),
  );
  await action('unknown room', () =>
    lab.upgrade('A'.repeat(24), 'A'.repeat(22)),
  );
  await action('knock without socket', () =>
    lab.post('/v1/join', { code, ...proof }),
  );
  await action('resume and connect', async () => {
    seats[1] = await seats[1]!.reconnect();
    await seats[1].rosterOf(2);
  });
  await action('junk message', () => seats[1]!.refusal('x'));
  await action('lock', () =>
    seats[0]!.ask({ type: 'lock', locked: true }, 'room'),
  );
  await action('lock without a change', () =>
    seats[0]!.ask({ type: 'lock', locked: true }, 'room'),
  );
  seats[0]!.send({ type: 'lock', locked: false });
  await seen(seats, ({ view }) => !view.locked);
  await action('leave, join again and connect', async () => {
    seats[1]!.send({ type: 'leave' });
    await seats[1]!.closed;
    const { resume, body } = guest();
    const { body: seated } = await lab.post('/v1/join', {
      room,
      secret,
      ...body,
    });
    seats[1] = await lab.connect(room, seated.ticket, resume);
    await seats[1].register();
    await seats[1].rosterOf(2);
  });
  await action('rotate', () => seats[0]!.ask({ type: 'rotate' }, 'invite'));
  await action('kick', () =>
    seats[0]!.ask({ type: 'kick', seat: 1 }, 'invite'),
  );
  await action('foreign Origin', () =>
    lab.upgrade(room, 'A'.repeat(22), { Origin: 'https://evil.test' }),
  );
  expect(table['attacker: wrong code']).toMatchObject({
    worker: 1,
    doRequests: 1,
    rows: 0,
  });
  expect(table['attacker: foreign Origin']).toMatchObject({ doRequests: 0 });
});

/** ADR-0003 traffic of a guest move: proposal, votes and certificate over the relay. */
test.each([2, 3, 4, 5, 6])(
  'a relayed match with %i seats',
  async (size) => {
    const moves = 150;
    const { seats } = await lab.match(size);
    const [host, ...others] = seats as [Client, ...Client[]];
    const relayed = (seat: Client) =>
      seat.frames.filter(({ type }) => type === 'relay').length;
    const cpu = await cpuMs();
    const cost = await measure(`${size} seats: relayed match`, async () => {
      for (let move = 0; move < moves; move++) {
        if (move % 10 === 0) await lab.advance(10_000);
        const before = seats.map(relayed);
        const reach = (index: number, count: number) =>
          seats[index]!.when(
            () => relayed(seats[index]!) >= before[index]! + count,
          );
        const all = frameTo(255, 300, size - 1);
        others[move % others.length]!.send(frameTo(0, 300));
        await reach(0, 1);
        host.send(all);
        await Promise.all(others.map((_, index) => reach(index + 1, 1)));
        for (const other of others) other.send(frameTo(0, 300));
        await reach(0, size);
        host.send(all);
        await Promise.all(others.map((_, index) => reach(index + 1, 2)));
      }
    });
    const frames = moves * (size + 2);
    const leases = Math.ceil(frames / LEASE_FRAMES);
    expect(cost).toMatchObject({
      worker: 0,
      rows: leases * COST.relay.rows,
      doRequests: frames / 20 + leases,
    });
    expect(cost.busyMs).toBeLessThan(leases * COST.relay.activeMs);
    if (process.env['MEASURE'])
      console.log(
        `${size} seats: workerd CPU per frame`,
        (((await cpuMs()) - cpu) * 1_000) / frames,
        'µs',
      );
  },
  60_000,
);

test.runIf(process.env['MEASURE'])(
  'an idle room hibernates by itself and sends nothing',
  async () => {
    const { seats } = await lab.match(2);
    await lab.counts();
    const frames = seats.map((seat) => seat.frames.length);
    await new Promise((resolve) => setTimeout(resolve, 12_000));
    expect(await lab.counts()).toMatchObject({
      messages: 0,
      rows: 0,
      boots: 0,
    });
    expect(seats.map((seat) => seat.frames.length)).toEqual(frames);
    seats[0]!.send({ type: 'lock', locked: true });
    await seen(seats, ({ view }) => view.locked);
    // A new constructor ran, so the object had left memory although two sockets were open.
    expect((await lab.counts()).boots).toBe(1);
  },
  20_000,
);

/** CPU time of the workerd processes that this test process started. */
async function cpuMs(): Promise<number> {
  if (!process.env['MEASURE']) return 0;
  return execFileSync('ps', ['-axo', 'ppid=,time=,comm='], { encoding: 'utf8' })
    .split('\n')
    .map((line) => line.trim().split(/\s+/))
    .filter(
      ([parent, , command]) =>
        Number(parent) === process.pid && command?.includes('workerd'),
    )
    .reduce((sum, [, time]) => {
      const parts = time!.split(':').map(Number);
      return sum + parts.reduce((total, part) => total * 60 + part, 0) * 1_000;
    }, 0);
}

afterAll(() => {
  if (process.env['MEASURE']) console.table(table);
});
