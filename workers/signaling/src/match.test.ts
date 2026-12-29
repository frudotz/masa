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
import { askRemoval, guest, lose, seen } from '../test/rules';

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
  await askRemoval(others, seat);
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
    // Two seats often report the same loss. The second report is no fault and changes nothing.
    const { since } = host.view.match.away[0]!;
    expect(await first.outcome({ type: 'missing', seat: 3 })).toBe('accepted');
    expect(first.view.match.away).toMatchObject([{ seat: 3, since }]);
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
    await askRemoval([host, first, second], 3);
  });

  test.each([
    ['two seats', 2, 'open', 1],
    ['two hidden seats', 2, 'hidden', 1],
    ['dealer lost', 3, 'hidden', 0],
  ] as const)(
    '%s: no removal, and the end after 120 s',
    async (_, size, information, seat) => {
      const { seats } = await lab.match(size, information);
      const lost = seats[seat]!;
      const others = await lose(lab, seats, lost);
      const remove = { type: 'remove', seat };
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
    await askRemoval(others, 1);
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

  test('a kicked guest still requires unanimous removal', async () => {
    const { seats } = await lab.match(3, 'hidden');
    seats[0]!.send({ type: 'kick', seat: 1 });
    const others = [seats[0]!, seats[2]!];
    await seen(others, ({ view }) => view.match.away[0]?.gone === true);
    await askRemoval(others, 1);
  });

  test('a hidden guest cannot rejoin after the same dealer opens the next epoch', async () => {
    const { seats, start } = await lab.match(4, 'hidden');
    const { others, grant } = await removeSeat(seats, seats[1]!, start.tip);
    expect(grant.grant.body).toMatchObject({
      epoch: 2,
      authority: 0,
      members: [0, 2, 3],
    });
    others[0]!.wire(await openingOf(others, grant, start.tip));
    await seen(others, ({ view }) => view.match.epoch?.open === true);
    const back = await seats[1]!.reconnect();
    expect(await back.outcome({ type: 'return' })).toBe('removed');
  });
});

/** Waits until everything this seat sent is answered. Returns the number of frames so far. */
async function answered(seat: Client): Promise<number> {
  const from = seat.frames.length;
  seat.send('x');
  return seat.when(() => {
    const at = seat.frames.findIndex(
      (frame, index) =>
        index >= from && frame.type === 'error' && frame.code === 'format',
    );
    return at >= 0 && at + 1;
  });
}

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
    await askRemoval(others, 2);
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
    await askRemoval(others, 2);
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
      const remove = { type: 'remove', seat: 2 };
      const returning = () => back.send({ type: 'return' });
      const removing = () => others.forEach((seat) => seat.send(remove));
      const decided = () =>
        seen(
          others,
          ({ view }) =>
            view.match.removal !== null || view.match.away.length === 0,
        );
      // Which socket wins a race is up to the machine. So the first two rounds fix the order, one
      // for each outcome, and the others send everything at once.
      const [first, second] =
        round % 2 ? [removing, returning] : [returning, removing];
      first!();
      if (round < 2) await decided();
      second!();
      await decided();
      const removed = others[0]!.view.match.removal !== null;
      // Answers to the messages above must not be mistaken for answers to the consents.
      const from = await Promise.all(others.map(answered));
      others.forEach((seat, index) => seat.wire(consents[index]!));
      if (removed) {
        await seen(others, (seat) => seat.grants().length > 0);
        expect(await back.outcome({ type: 'return' })).toBe('removed');
      } else {
        await Promise.all(others.map(answered));
        others.forEach((seat, index) => {
          const errors = seat.frames
            .slice(from[index])
            .flatMap((frame) => (frame.type === 'error' ? [frame.code] : []));
          expect(errors).toEqual(['refused', 'format']);
          expect(seat.grants()).toEqual([]);
        });
      }
      outcomes.add(removed ? 'removed' : 'returned');
    }
    expect([...outcomes].sort()).toEqual(['removed', 'returned']);
  });

  test('a blink of another seat does not cancel the permission', async () => {
    const { seats, start } = await lab.match(4);
    const others = await lose(lab, seats, seats[3]!);
    await askRemoval(others, 3);
    others[0]!.send({ type: 'missing', seat: 1 });
    await seen(others, ({ view }) => view.match.away.length === 2);
    others[1]!.send({ type: 'return' });
    await seen(others, ({ view }) => view.match.away.length === 1);
    expect(others[2]!.view.match.removal?.seat).toBe(3);
    // The seat that is out has no say about the others.
    const out = await seats[3]!.reconnect();
    expect(out.view.match.removal?.seat).toBe(3);
    expect(await out.outcome({ type: 'missing', seat: 0 })).toBe('refused');
    for (const seat of others) seat.wire(await consentOf(seat, 3, start.tip));
    await seen(others, (seat) => seat.grants().length === 1);
  });

  test('a late BASE certificate still opens the epoch, and only then a removal starts', async () => {
    const { room, seats, start } = await lab.match(4);
    const { others, grant } = await removeSeat(seats, seats[3]!, start.tip);
    const opening = await openingOf(others, grant, start.tip);
    // The seats play on. The certificate did not reach the room, and another seat is lost.
    const remaining = await lose(lab, others, others[2]!);
    const remove = { type: 'remove', seat: 2 };
    expect(remaining[0]!.view.match.epoch).toMatchObject({
      number: 2,
      open: false,
    });
    expect(await remaining[0]!.outcome(remove)).toBe('refused');
    await lab.evict(room);
    remaining[1]!.wire(opening);
    await seen(remaining, ({ view }) => view.match.epoch?.open === true);
    await askRemoval(remaining, 2);
    for (const seat of remaining)
      seat.wire(await consentOf(seat, 2, start.tip, 2));
    const next = await remaining[0]!.when(() =>
      remaining[0]!.grants().find(({ grant }) => grant.body.epoch === 3),
    );
    expect(next.grant.body.members).toEqual([0, 1]);
  });

  test('a seat that finishes the previous change late still gets the window and consents', async () => {
    const { room, seats, start } = await lab.match(4);
    const { others, grant } = await removeSeat(seats, seats[3]!, start.tip);
    const opening = await openingOf(others, grant, start.tip);
    others[0]!.wire(opening);
    await seen(others, ({ view }) => view.match.epoch?.open === true);
    const [host, late, lost] = others as [Client, Client, Client];
    await lose(lab, others, lost);
    await askRemoval([host, late], 2);
    // `late` was busy and ignored all of that. Now it is done, and the room answers it alone.
    await lab.evict(room);
    const window = {
      removal: { seat: 2 },
      away: [{ seat: 2 }],
      epoch: { number: 2, open: true },
    };
    const hostFrames = host.frames.length;
    const wire = new TextDecoder().decode(encodeWire(opening));
    expect((await late.ask(wire, 'room')).match).toMatchObject(window);
    const request = { type: 'state', match: null };
    expect((await late.ask(request, 'room')).match).toMatchObject(window);
    expect(host.frames.length).toBe(hostFrames);
    late.wire(await consentOf(late, 2, start.tip, 2));
    expect(await late.refusal('x')).toBe('format');
    // It has consented: the same evidence gets no answer any more.
    const lateFrames = late.frames.length;
    late.send(wire);
    expect(await late.refusal('x')).toBe('format');
    expect(late.frames.length).toBe(lateFrames + 1);
    host.wire(await consentOf(host, 2, start.tip, 2));
    await seen([host, late], (seat) => seat.grants().length === 2);
  });

  test('a seat removed two changes ago gets every GRANT and BASE, also after the next match began', async () => {
    const { room, seats, start } = await lab.match(4);
    const first = await removeSeat(seats, seats[3]!, start.tip);
    const base = await openingOf(first.others, first.grant, start.tip);
    first.others[0]!.wire(base);
    await seen(first.others, ({ view }) => view.match.epoch?.open === true);
    const second = await removeSeat(
      first.others,
      first.others[2]!,
      start.tip,
      2,
    );
    const [host] = second.others as [Client];
    const chain = (seat: Client) =>
      seat.frames.flatMap((frame) => {
        if (frame.type !== 'wire' || !('kind' in frame.message)) return [];
        const { message } = frame;
        if (message.kind === 'EPOCH_GRANT')
          return [`GRANT ${message.grant.body.epoch}`];
        return message.kind === 'BASE_CERTIFICATE'
          ? [`BASE ${message.epoch}`]
          : [];
      });
    const { roomKey, match } = host.view;
    const trust = { room, roomKey, match: match.id };
    const known = await authenticate(
      encodeWire(start.certificate),
      port,
      trust,
    );
    const pinned = { ...trust, start: asVerifiedStart(known!)! };

    await lab.evict(room);
    const back = await seats[3]!.reconnect();
    await back.when(() => chain(back).length === 3);
    expect(chain(back)).toEqual(['GRANT 2', 'BASE 2', 'GRANT 3']);

    // The BASE of epoch 3 never reaches the room. Its GRANT is kept all the same.
    host.send({ type: 'next' });
    await back.until((view) => view.match.id !== match.id);
    await lab.evict(room);
    const again = await back.reconnect();
    await again.ask({ type: 'state', match: null }, 'room');
    expect(chain(again)).toEqual([]);
    await again.ask({ type: 'state', match: match.id }, 'room');
    await again.when(() => chain(again).length === 3);
    expect(chain(again)).toEqual(['GRANT 2', 'BASE 2', 'GRANT 3']);
    for (const frame of again.frames)
      if (frame.type === 'wire' && 'kind' in frame.message)
        expect(
          await authenticate(encodeWire(frame.message), port, pinned),
        ).not.toBeNull();
    // It ends with the room.
    await lab.advance(12 * 60 * 60_000);
    await lab.alarm(room);
    await expect.poll(async () => (await lab.room(room)).rows).toEqual([]);
  });

  test('a consent counts only from its own seat, for this epoch and this removal', async () => {
    const { seats, start } = await lab.match(4);
    const others = await lose(lab, seats, seats[3]!);
    const [host, first, second] = others as [Client, Client, Client];
    // Too early: nobody closed the way back.
    expect(await host.refusedWire(await consentOf(host, 3, start.tip))).toBe(
      'refused',
    );
    await askRemoval(others, 3);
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
    await askRemoval(others, 2);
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
