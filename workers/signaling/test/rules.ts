import { expect } from 'vitest';
import { bodyHash } from '@masa/protocol';
import type { Body } from '@masa/protocol';
import { consentOf, hashOf, port, token } from './lab';
import type { Client, Lab, Mutation } from './lab';

/**
 * The three rules that must never break. Each check runs against the product and again against
 * builds in which the rule is broken on purpose. There it has to fail.
 */
export type Rule = {
  readonly name: string;
  readonly check: (lab: Lab) => Promise<void>;
  readonly broken: readonly (readonly Mutation[])[];
};

export const seen = (
  seats: readonly Client[],
  test: (seat: Client) => boolean,
) => Promise.all(seats.map((seat) => seat.when(() => test(seat))));

/** Seat `lost` disappears, a member reports it, and 30 s pass. */
export async function lose(lab: Lab, seats: readonly Client[], lost: Client) {
  const others = seats.filter((seat) => seat !== lost);
  const number = lost.seat;
  lost.drop();
  await seen(
    others,
    ({ view }) => !view.seats.find(({ seat }) => seat === number)?.online,
  );
  others[0]!.send({ type: 'missing', seat: number });
  await seen(others, ({ view }) =>
    view.match.away.some(({ seat }) => seat === number),
  );
  await lab.advance(30_000);
  return others;
}

/** Every remaining seat asks, and the way back closes. */
export async function askRemoval(others: readonly Client[], seat: number) {
  for (const other of others) other.send({ type: 'remove', seat });
  await seen(others, ({ view }) => view.match.removal?.seat === seat);
}

const closesTheWayBackFirst: Rule = {
  name: 'the way back is durably closed before seats may consent',
  async check(lab) {
    const { room, seats, start } = await lab.match(3);
    const others = await lose(lab, seats, seats[2]!);
    await askRemoval(others, 2);
    // From here an honest seat may promise to sign nothing more. The object may also restart now.
    await lab.evict(room);
    const back = await seats[2]!.reconnect();
    expect(await back.outcome({ type: 'return' })).toBe('removed');
    for (const seat of others) seat.wire(await consentOf(seat, 2, start.tip));
    await seen(others, (seat) => seat.grants().length > 0);
    expect(others[0]!.view.match.epoch?.members).toEqual([0, 1]);
  },
  broken: [
    // Seats are told at once, but the way back closes only with the first consent.
    [
      {
        file: 'match.ts',
        find: "if (!active(match).includes(seat)) return 'removed';",
        replace:
          "if (match.removal?.seat === seat && match.removal.consents.length > 0) return 'removed';",
      },
    ],
    // Seats are told, but the decision is only in memory.
    [
      {
        file: 'room.ts',
        find: `        this.update((draft) => {
          draft.match.removal = { seat, since: now, consents: [] };
        });`,
        replace: `        this.state = structuredClone(this.state!);
        this.state.match.removal = { seat, since: now, consents: [] };`,
      },
    ],
  ],
};

const oneGrantPerEpoch: Rule = {
  name: 'one GRANT per epoch',
  async check(lab) {
    const { room, seats, start } = await lab.match(4);
    const others = await lose(lab, seats, seats[3]!);
    await askRemoval(others, 3);
    const consents = await Promise.all(
      others.map((seat) => consentOf(seat, 3, start.tip)),
    );
    others.forEach((seat, index) => seat.wire(consents[index]!));
    await seen(others, (seat) => seat.grants().length > 0);
    await lab.evict(room);
    // A seat now names another tip, and all repeat their consent after the restart.
    const tip = { revision: 1, hash: start.hash };
    others[1]!.wire(await consentOf(others[1]!, 3, tip));
    others.forEach((seat, index) => seat.wire(consents[index]!));
    await seen(others, (seat) => seat.grants().length >= 4);
    const ids = new Set<string>();
    for (const seat of others)
      for (const { grant } of seat.grants())
        ids.add(await bodyHash(port.sha256, grant.body as Body<'GRANT'>));
    expect(ids.size).toBe(1);
    // The new epoch is not open yet, so nobody else can be removed.
    others[0]!.send({ type: 'missing', seat: 2 });
    await seen(others, ({ view }) => view.match.away.length === 2);
    await lab.advance(30_000);
    expect(await others[0]!.outcome({ type: 'remove', seat: 2 })).toBe(
      'refused',
    );
  },
  broken: [
    [
      { file: 'room.ts', find: 'if (!state.match.grant) {', replace: '{' },
      { file: 'match.ts', find: '    match.grant ||\n', replace: '' },
      {
        file: 'match.ts',
        find: `    match.grant === null &&
    match.removal !== null &&`,
        replace: '    match.removal !== null &&',
      },
      {
        file: 'match.ts',
        find: `remaining(match).includes(seat) &&
    !match.removal.consents.some(({ body }) => body.seat === seat)`,
        replace: 'remaining(match).includes(seat)',
      },
      {
        file: 'room.ts',
        find: 'draft.match.removal!.consents.push(consent);',
        replace:
          'draft.match.removal!.consents = [...draft.match.removal!.consents.filter(({ body }) => body.seat !== consent.body.seat), consent];',
      },
    ],
    [
      {
        file: 'match.ts',
        find: `    match.grant === null &&
    match.removal === null &&`,
        replace: '',
      },
      {
        file: 'match.ts',
        find: '    match.away.length === 1 &&\n    away?.seat === seat &&\n',
        replace: '',
      },
    ],
  ],
};

const budgetFailsClosed: Rule = {
  name: 'no budget answer means no room and no relay',
  async check(lab) {
    const { seats } = await lab.table(2);
    await lab.set({ budgetDown: true });
    try {
      const { status, body } = await lab.create();
      expect(status).toBe(503);
      expect(body).toMatchObject({ error: 'quota', reason: 'unknown' });
      expect(body.resetAt).toBeGreaterThan(lab.now());
      const error = await seats[1]!.ask(frameTo(0), 'error');
      expect(error).toMatchObject({ code: 'quota', lane: 'relay' });
      expect(seats[0]!.frames.some(({ type }) => type === 'relay')).toBe(false);
    } finally {
      await lab.set({ budgetDown: false });
    }
    // The count itself is lost: closed for today, open again tomorrow.
    for (const ledger of [null, '{"day":1}', 'x']) {
      await lab.writeLedger(ledger);
      expect((await lab.create()).body.reason).toBe('unknown');
      expect((await lab.create()).body.reason).toBe('daily');
      await lab.advance(86_400_000);
      expect((await lab.create()).status).toBe(200);
    }
  },
  broken: [
    [
      {
        file: 'room.ts',
        find: `    } catch {
      return denied('unknown', this.now());`,
        replace: `    } catch {
      return { ok: true, code: false, scarce: false };`,
      },
    ],
    [
      {
        file: 'budget.ts',
        find: `        this.save(closedLedger(today));
        return denied('unknown', now);`,
        replace: '        ledger = newLedger(today);',
      },
    ],
  ],
};

export const rules = [
  closesTheWayBackFirst,
  oneGrantPerEpoch,
  budgetFailsClosed,
];

/** A relay frame with one opaque record of `size` bytes for each receiver. */
export function frameTo(to: number, size = 64, receivers = 1, epoch = 1) {
  const bytes = new Uint8Array(6 + receivers * (size + 2)).fill(7);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, epoch);
  bytes[4] = 255;
  bytes[5] = to;
  for (let at = 6; at < bytes.length; at += size + 2) view.setUint16(at, size);
  return bytes;
}

export const guest = (name = 'Guest') => {
  const resume = token();
  return { resume, body: { name, resume: hashOf(resume) } };
};
