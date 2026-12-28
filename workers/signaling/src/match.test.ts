import {
  asVerifiedStart,
  authenticate,
  bodyHash,
  encodeWire,
} from '@masa/protocol';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import {
  agree,
  consentOf,
  hashOf,
  openingOf,
  port,
  startLab,
  token,
} from '../test/lab';
import type { Client, Lab } from '../test/lab';
import { guest, lose, seen } from '../test/rules';

let lab: Lab;
beforeAll(async () => {
  lab = await startLab();
});
afterAll(() => lab.stop());

/** Loses `lost`, closes its way back and lets every other seat consent. */
async function removeSeat(
  seats: readonly Client[],
  lost: Client,
  tip: { revision: number; hash: string },
  epoch = 1,
) {
  const seat = lost.seat;
  const others = await lose(lab, seats, lost);
  others[0]!.send({ type: 'remove', seat });
  await seen(others, ({ view }) => view.match.removal !== null);
  for (const other of others)
    other.wire(await consentOf(other, seat, tip, epoch));
  const grant = await others[0]!.when(() =>
    others[0]!.grants().find(({ grant }) => grant.body.epoch === epoch + 1),
  );
  return { others, grant };
}

describe('START', () => {
  test('is stored once, and every joining client gets the current match id', async () => {
    const { room, secret, seats, start } = await lab.match(2);
    expect(room).toMatch(/^[A-Z2-7]{24}$/);
    const { match } = seats[0]!.view;
    expect(match).toMatchObject({
      start: start.hash,
      epoch: { number: 1, members: [0, 1], authority: 0, open: true },
    });
    const { resume, body } = guest();
    const joined = await lab.post('/v1/join', { room, secret, ...body });
    const late = await lab.connect(room, joined.body.ticket, resume);
    await late.when(() => late.view);
    expect(late.view.match).toEqual(match);
    // Repeating the same START is harmless.
    const rows = (await lab.room(room)).rows;
    seats[1]!.wire(start.certificate);
    expect(await seats[1]!.refusal('x')).toBe('format');
    expect((await lab.room(room)).rows).toEqual(rows);
  });

  test('of an earlier match is refused after `next`', async () => {
    const { seats, start } = await lab.match(2);
    const old = seats[0]!.view.match.id;
    seats[0]!.send({ type: 'next' });
    await seen(seats, ({ view }) => view.match.id !== old);
    expect(seats[1]!.view.match).toMatchObject({ start: null, epoch: null });
    expect(await seats[0]!.refusedWire(start.certificate)).toBe('refused');
    const rematch = await agree(seats);
    seats[0]!.wire(rematch.certificate);
    await seen(seats, ({ view }) => view.match.start === rematch.hash);
  });

  test('needs every signature, this room, and the current keys', async () => {
    const { seats } = await lab.table(3);
    const [host, first, second] = seats as [Client, Client, Client];
    const { certificate } = await agree(seats);
    const forged = await agree([host, first, second]);
    // S-06: a signature made with the key of another seat.
    const swapped = {
      ...forged.certificate,
      signatures: forged.certificate.signatures.map((item, index, all) => ({
        ...item,
        sig: all[(index + 1) % 3]!.sig,
      })),
    };
    expect(await host.refusedWire(swapped)).toBe('refused');
    const incomplete = {
      ...certificate,
      signatures: certificate.signatures.slice(0, 2),
    };
    expect(await host.refusedWire(incomplete)).toBe('refused');
    const elsewhere = await lab.table(3);
    expect(await elsewhere.seats[0]!.refusedWire(certificate)).toBe('refused');
    // A seat gets a new key, so the signed roster is out of date.
    const { signingKey } = first.roster!.body.members[1]!;
    first.key = undefined as never;
    await first.register();
    await host.when(
      () => host.roster!.body.members[1]!.signingKey !== signingKey,
    );
    expect(host.roster!.body.members[1]!.sessionGeneration).toBe(4);
    expect(await host.refusedWire(certificate)).toBe('refused');
    expect(host.view.match.start).toBeNull();
  });

  test('fixes the keys: a seat with a new key cannot sign on', async () => {
    const { seats } = await lab.match(2);
    const back = await seats[1]!.reconnect();
    const key = back.key;
    back.key = undefined as never;
    await back.register();
    const error = await back.when(() =>
      back.frames.find((frame) => frame.type === 'error'),
    );
    expect(error).toMatchObject({ code: 'key-locked' });
    back.key = key;
    await back.register();
    await back.when(
      () => back.roster?.body.members[1]!.relayKey === back.relayKey,
    );
  });

  test('a key of another seat cannot be registered', async () => {
    const { seats } = await lab.table(2);
    const { signingKey } = seats[0]!.roster!.body.members[0]!;
    const stolen = { type: 'register', signingKey, relayKey: null };
    expect(await seats[1]!.refusal(stolen)).toBe('refused');
  });

  test('ROSTER is signed by the room, and carries relay keys of open sockets only', async () => {
    const { room, seats } = await lab.table(2);
    const [host, other] = seats as [Client, Client];
    const { roomKey, match } = host.view;
    const trust = { room, roomKey, match: match.id };
    const wire = encodeWire(host.roster!);
    expect(await authenticate(wire, port, trust)).not.toBeNull();
    const { relayKey, connectionGeneration } = host.roster!.body.members[1]!;
    expect(relayKey).toBe(other.relayKey);
    other.drop();
    await host.when(() => host.roster!.body.members[1]!.relayKey === null);
    const back = await other.reconnect();
    const member = await host.when(() => {
      const [, item] = host.roster!.body.members;
      return item!.relayKey === back.relayKey && item;
    });
    expect(member.connectionGeneration).toBe(connectionGeneration + 1);
    expect(member.sessionGeneration).toBe(
      other.roster!.body.members[1]!.sessionGeneration,
    );
  });
});

describe('absence', () => {
  test('a lost socket alone pauses nothing', async () => {
    const { room, seats } = await lab.match(2);
    const rows = (await lab.room(room)).rows;
    seats[1]!.drop();
    await seats[0]!.until((view) => !view.seats[1]!.online);
    expect(seats[0]!.view.match.away).toEqual([]);
    expect((await lab.room(room)).rows).toEqual(rows);
  });

  test('a return before the way back closes brings the match back', async () => {
    const { seats } = await lab.match(3);
    const others = await lose(lab, seats, seats[2]!);
    const back = await seats[2]!.reconnect();
    back.send({ type: 'return' });
    await seen(others, ({ view }) => view.match.away.length === 0);
    expect(await others[0]!.outcome({ type: 'remove', seat: 2 })).toBe(
      'refused',
    );
  });

  test('removal needs 30 s, exactly one absent seat, and a member', async () => {
    const { seats } = await lab.match(4);
    const [host, first, second, third] = seats as [
      Client,
      Client,
      Client,
      Client,
    ];
    const remove = { type: 'remove', seat: 3 };
    expect(await host.outcome(remove)).toBe('refused');
    host.send({ type: 'missing', seat: 3 });
    await seen(seats, ({ view }) => view.match.away.length === 1);
    expect(await host.outcome({ type: 'missing', seat: 3 })).toBe('refused');
    expect(await host.outcome({ type: 'missing', seat: 0 })).toBe('refused');
    await lab.advance(29_000);
    expect(await host.outcome(remove)).toBe('refused');
    await lab.advance(1_000);
    expect(await third.outcome(remove)).toBe('refused');
    first.send({ type: 'missing', seat: 2 });
    await seen(seats, ({ view }) => view.match.away.length === 2);
    expect(await host.outcome(remove)).toBe('refused');
    second.send({ type: 'return' });
    await seen(seats, ({ view }) => view.match.away.length === 1);
    host.send(remove);
    await seen(seats, ({ view }) => view.match.removal?.seat === 3);
    // A second request does not start the 30 s again.
    expect(await first.outcome(remove)).toBe('refused');
  });

  test.each([
    ['two seats', 2, 'open'],
    ['hidden information', 3, 'hidden'],
  ] as const)(
    '%s: no removal, and the end after 120 s',
    async (_, size, information) => {
      const { seats } = await lab.match(size, information);
      const lost = seats.at(-1)!;
      const others = await lose(lab, seats, lost);
      const remove = { type: 'remove', seat: size - 1 };
      expect(await others[0]!.outcome(remove)).toBe('refused');
      await lab.advance(90_000);
      const back = await lost.reconnect();
      back.send({ type: 'return' });
      await seen(others, ({ view }) => view.match.ended === 'timeout');
    },
  );

  test('a seat that leaves can be replaced by the vote at once', async () => {
    const { seats } = await lab.match(3);
    seats[1]!.send({ type: 'leave' });
    const others = [seats[0]!, seats[2]!];
    await seen(others, ({ view }) => view.match.away[0]?.gone === true);
    others[0]!.send({ type: 'remove', seat: 1 });
    await seen(others, ({ view }) => view.match.removal?.seat === 1);
  });

  test('its number stays reserved until the next match', async () => {
    const { room, secret, seats } = await lab.match(3);
    seats[1]!.send({ type: 'leave' });
    await seats[0]!.until((view) => view.seats.length === 2);
    const join = async () =>
      (await lab.post('/v1/join', { room, secret, ...guest().body })).body.seat;
    expect(await join()).toBe(3);
    expect(await join()).toBeUndefined();
    seats[0]!.send({ type: 'next' });
    await seats[0]!.until((view) => view.match.start === null);
    expect(await join()).toBe(1);
  });

  test('a kick ends a hidden-information match', async () => {
    const { seats } = await lab.match(3, 'hidden');
    seats[0]!.send({ type: 'kick', seat: 1 });
    await seen(
      [seats[0]!, seats[2]!],
      ({ view }) => view.match.ended === 'left',
    );
  });
});

describe('change of members', () => {
  test('host lost: GRANT names the lowest seat, BASE opens, and a second change works', async () => {
    const { room, seats, start } = await lab.match(4);
    const [host] = seats;
    const { others, grant } = await removeSeat(seats, host!, start.tip);
    expect(grant.grant.body).toMatchObject({
      epoch: 2,
      removed: 0,
      members: [1, 2, 3],
      authority: 1,
      previousOpening: start.hash,
    });
    // Clients accept it with nothing but the room key and their START.
    const { roomKey, match } = others[0]!.view;
    const trust = { room, roomKey, match: match.id };
    const known = await authenticate(
      encodeWire(start.certificate),
      port,
      trust,
    );
    const pinned = { ...trust, start: asVerifiedStart(known!)! };
    expect(await authenticate(encodeWire(grant), port, pinned)).not.toBeNull();
    // Recovery already runs over the new star.
    expect(others[0]!.view).toMatchObject({ hub: 1, owner: 0 });

    const opening = await openingOf(others, grant, start.tip);
    expect(
      await others[0]!.refusedWire({
        ...opening,
        signatures: opening.signatures.slice(0, 2),
      }),
    ).toBe('refused');
    others[2]!.wire(opening);
    await seen(others, ({ view }) => view.match.epoch?.open === true);
    expect(others[0]!.view).toMatchObject({
      owner: 1,
      match: { epoch: { number: 2, authority: 1 }, away: [], removal: null },
    });
    // The old host watches, but it is out.
    const back = await host!.reconnect();
    expect(await back.outcome({ type: 'return' })).toBe('removed');

    const second = await removeSeat(others, others[2]!, start.tip, 2);
    expect(second.grant.grant.body).toMatchObject({
      epoch: 3,
      members: [1, 2],
      authority: 1,
    });
    const last = await openingOf(second.others, second.grant, start.tip);
    second.others[0]!.wire(last);
    await seen(second.others, ({ view }) => view.match.epoch?.open === true);
    // Two seats are left: nobody can be removed any more.
    second.others[0]!.send({ type: 'missing', seat: 2 });
    await seen(second.others, ({ view }) => view.match.away.length === 1);
    await lab.advance(30_000);
    expect(await second.others[0]!.outcome({ type: 'remove', seat: 2 })).toBe(
      'refused',
    );
  });

  test('M-09 the object restarts at every step, and the epoch is granted once', async () => {
    const { room, seats, start } = await lab.match(3);
    const others = await lose(lab, seats, seats[2]!);
    await lab.evict(room);
    others[0]!.send({ type: 'remove', seat: 2 });
    await seen(others, ({ view }) => view.match.removal !== null);
    const consents = await Promise.all(
      others.map((seat) => consentOf(seat, 2, start.tip)),
    );
    await lab.evict(room);
    others[0]!.wire(consents[0]!);
    expect(await others[0]!.refusal('x')).toBe('format');
    await lab.evict(room);
    others[1]!.wire(consents[1]!);
    await seen(others, (seat) => seat.grants().length === 1);
    await lab.evict(room);
    // The GRANT got lost on the way. A reconnect brings the same one.
    const back = await others[1]!.reconnect();
    await back.when(() => back.grants().length > 0);
    const ids = await Promise.all(
      [...others[0]!.grants(), ...back.grants()].map(({ grant }) =>
        bodyHash(port.sha256, grant.body),
      ),
    );
    expect(new Set(ids).size).toBe(1);
    await lab.evict(room);
    const opening = await openingOf(
      [others[0]!, back],
      back.grants()[0]!,
      start.tip,
    );
    back.wire(opening);
    await back.until((view) => view.match.epoch?.open === true);
    expect(back.view.match.epoch).toMatchObject({ number: 2, members: [0, 1] });
  });

  test('M-09 a restart between the last consent and the GRANT loses nothing', async () => {
    // The build stops after it stored the consent, as a crash would.
    const crashing = await startLab({
      mutations: [
        {
          file: 'room.ts',
          find: 'if (!grant) return;',
          replace:
            'if (!grant || !(globalThis as { recovered?: boolean }).recovered) { (globalThis as { recovered?: boolean }).recovered = !!grant; return; }',
        },
      ],
    });
    const { room, seats, start } = await crashing.match(3);
    const others = await lose(crashing, seats, seats[2]!);
    others[0]!.send({ type: 'remove', seat: 2 });
    await seen(others, ({ view }) => view.match.removal !== null);
    for (const seat of others) seat.wire(await consentOf(seat, 2, start.tip));
    expect(await others[1]!.refusal('x')).toBe('format');
    expect(others[0]!.grants()).toEqual([]);
    await crashing.evict(room);
    // Even after the 30 s: all consents were in time.
    await crashing.advance(31_000);
    const back = await others[1]!.reconnect();
    const grant = await back.when(() => back.grants()[0]);
    expect(grant.grant.body.epoch).toBe(2);
    await crashing.stop();
  });

  test('parallel removals, returns and consents end in exactly one outcome', async () => {
    const outcomes = new Set<string>();
    for (let round = 0; round < 12; round++) {
      const { seats, start } = await lab.match(3);
      const others = await lose(lab, seats, seats[2]!);
      const back = await seats[2]!.reconnect();
      const consents = await Promise.all(
        others.map((seat) => consentOf(seat, 2, start.tip)),
      );
      const messages = [
        () => back.send({ type: 'return' }),
        () => others[0]!.send({ type: 'remove', seat: 2 }),
        () => others[1]!.send({ type: 'remove', seat: 2 }),
      ];
      if (round % 2) messages.reverse();
      for (const send of messages) send();
      await seen(
        others,
        ({ view }) =>
          view.match.removal !== null || view.match.away.length === 0,
      );
      const removed = others[0]!.view.match.removal !== null;
      others.forEach((seat, index) => seat.wire(consents[index]!));
      if (removed) {
        await seen(others, (seat) => seat.grants().length > 0);
        expect(await back.outcome({ type: 'return' })).toBe('removed');
      } else {
        for (const seat of others)
          await seat.when(() =>
            seat.frames.some(
              (frame) => frame.type === 'error' && frame.code === 'refused',
            ),
          );
        expect(others.flatMap((seat) => seat.grants())).toEqual([]);
      }
      outcomes.add(removed ? 'removed' : 'returned');
    }
    expect([...outcomes].sort()).toEqual(['removed', 'returned']);
  });

  test('a consent counts only from its own seat, for this epoch and this removal', async () => {
    const { seats, start } = await lab.match(4);
    const others = await lose(lab, seats, seats[3]!);
    const [host, first, second] = others as [Client, Client, Client];
    // Too early: nobody closed the way back.
    expect(await host.refusedWire(await consentOf(host, 3, start.tip))).toBe(
      'refused',
    );
    host.send({ type: 'remove', seat: 3 });
    await seen(others, ({ view }) => view.match.removal !== null);
    const foreign = await consentOf(first, 3, start.tip);
    for (const consent of [
      foreign, // sent by another seat
      { ...foreign, body: { ...foreign.body, seat: 0 } }, // wrong key
      await consentOf(host, 2, start.tip),
      await consentOf(host, 3, start.tip, 2),
    ])
      expect(await host.refusedWire(consent)).toBe('refused');
    host.wire(await consentOf(host, 3, start.tip));
    first.wire(foreign);
    expect(await first.refusal('x')).toBe('format');
    expect(host.grants()).toEqual([]);
    // The third consent comes too late.
    await lab.advance(30_000);
    second.wire(await consentOf(second, 3, start.tip));
    await seen(others, ({ view }) => view.match.ended === 'no-agreement');
    expect(host.grants()).toEqual([]);
  });

  test('other signed messages are not taken', async () => {
    const { room, seats, start } = await lab.match(2);
    const vote = await seats[1]!.sign({
      kind: 'VOTE',
      room,
      start: start.hash,
      epoch: 1,
      seat: 1,
      tip: start.tip,
    });
    expect(await seats[1]!.refusedWire(vote)).toBe('refused');
  });

  test('a resumed seat of a running match can still consent', async () => {
    const { room, seats, start } = await lab.match(3);
    const others = await lose(lab, seats, seats[2]!);
    others[0]!.send({ type: 'remove', seat: 2 });
    await seen(others, ({ view }) => view.match.removal !== null);
    const next = token();
    const { body } = await lab.post('/v1/resume', {
      room,
      current: others[1]!.resume,
      next: hashOf(next),
    });
    const back = await lab.connect(room, body.ticket, next);
    back.key = others[1]!.key;
    await back.until((view) => view.match.removal?.seat === 2);
    back.wire(await consentOf(back, 2, start.tip));
    others[0]!.wire(await consentOf(others[0]!, 2, start.tip));
    await back.when(() => back.grants().length > 0);
  });
});
