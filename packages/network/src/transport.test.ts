import { relayPayloadLimit } from '@masa/protocol';
import { describe, expect, test } from 'vitest';
import { item, Star } from '../test/rtc';
import { ITEM_BYTES, pack, PACKET_BYTES, Parts, unpack } from './packet';
import { relayCipher } from './relay';
import { DIRECT_MS } from './transport';

const quota = (reason: 'daily' | 'room', resetAt: number) =>
  ({ type: 'error', code: 'quota', lane: 'relay', reason, resetAt }) as const;

describe('direct links', () => {
  test('connect every guest with the hub and need few signals', async () => {
    const star = await Star.of(4);
    expect(star.paths()).toEqual(Array(6).fill('direct'));
    star.clock.advance(500);
    // A description and a batch of candidates in each direction, for each guest.
    expect(star.signals).toHaveLength(3 * 4);
    star.send(0, [1, 2, 3], 'hello');
    star.send(2, [0], 'back');
    await star.idle();
    expect(star.seats.map(({ got }) => got)).toEqual([
      ['2:back'],
      ['0:hello'],
      ['0:hello'],
      ['0:hello'],
    ]);
    expect(star.frames).toEqual([]);
  });

  test('send all candidates of a setup in one message', async () => {
    const star = await Star.of(2);
    star.clock.advance(500);
    const batches = () =>
      star.signals.flatMap(({ signal }) =>
        signal.type === 'candidates' ? [signal.candidates.length] : [],
      );
    expect(batches()).toEqual([2, 2]);
    // Another network: ten candidates that come one by one, the last ones from a slow STUN server.
    const [peer] = star.rtc.peers;
    const find = (candidate: object | null) =>
      peer!.onicecandidate!({ candidate });
    for (let count = 0; count < 10; count++) {
      find({ candidate: 'fake', sdpMid: '0', sdpMLineIndex: count });
      star.clock.advance(45);
    }
    expect(batches()).toEqual([2, 2]);
    // The end of gathering ends the wait.
    find(null);
    expect(batches()).toEqual([2, 2, 10]);
    // Without that end they do not wait forever.
    find({ candidate: 'fake', sdpMid: '0', sdpMLineIndex: 0 });
    star.clock.advance(499);
    expect(batches()).toHaveLength(3);
    star.clock.advance(1);
    expect(batches()).toEqual([2, 2, 10, 1]);
  });

  test('answers the newest throttled offer when a slot opens', async () => {
    const star = await Star.of(2);
    const hub = star.seats[0]!.transport;
    const offer = star.signals.find(
      ({ from, signal }) => from === 1 && signal.type === 'description',
    )!.signal;
    // One offer has already been answered during setup.
    for (let i = 0; i < 9; i++) hub.signal(1, offer);
    const before = hub['peers'].get(1)!.offers.length;
    expect(before).toBe(10);
    hub.signal(1, offer);
    hub.signal(1, offer);
    expect(hub['peers'].get(1)!.offers).toHaveLength(10);
    star.clock.advance(59_999);
    expect(hub['peers'].get(1)!.offers).toHaveLength(10);
    star.clock.advance(1);
    expect(hub['peers'].get(1)!.offers).toHaveLength(1);
  });

  test.each([0, 1])(
    'end at once when seat %i does not want to show its address any more',
    async (seat) => {
      const star = await Star.of(3);
      const { transport } = star.seats[seat]!;
      const peers = star.rtc.peers.length;
      transport.choose({ rtc: null, relay: true });
      await star.idle();
      expect([...transport['peers'].values()].map(({ link }) => link)).toEqual(
        seat === 0 ? [null, null] : [null],
      );
      const other = seat === 0 ? 1 : 0;
      star.send(seat, [other], 'one');
      await star.idle();
      expect(star.seats[other]!.got).toEqual([`${seat}:one`]);
      // The browser on the other side hears of the end.
      star.seats[other]!.transport['peers'].get(seat)!.link!.close();
      star.send(seat, [other], 'two');
      await star.idle();
      star.send(other, [seat], 'three');
      await star.idle();
      expect(star.seats[seat]!.got).toEqual([`${other}:three`]);
      // Nor does a later offer of the others get an answer.
      star.signals.length = 0;
      star.clock.advance(600_000);
      await star.idle();
      expect(star.signals.filter(({ from }) => from === seat)).toEqual([]);
      const own = star.rtc.peers.slice(peers);
      expect(
        own.every(({ connectionState }) => connectionState !== 'connected'),
      ).toBe(true);
      expect(transport.path(other)).toBe('relay');
    },
  );

  test('come back when the guest allows them again', async () => {
    const star = await Star.of(2);
    const { transport } = star.seats[1]!;
    transport.choose({ rtc: null, relay: true });
    await star.idle();
    expect(transport.path(0)).toBe('relay');
    transport.choose({ rtc: star.rtc.port, relay: true });
    await star.idle();
    expect(star.paths()).toEqual(['direct', 'direct']);
  });

  test('go on without the room', async () => {
    const star = await Star.of(2);
    for (const { room, transport } of star.seats) {
      room.open = false;
      transport.update();
    }
    star.clock.advance(3_600_000);
    star.send(0, [1], 'still here');
    await star.idle();
    expect(star.paths()).toEqual(['direct', 'direct']);
    expect(star.seats[1]!.got).toEqual(['0:still here']);
  });

  test('are not touched by a used up quota', async () => {
    const star = await Star.of(2);
    const later = star.clock.now() + 60_000;
    for (const { transport } of star.seats)
      for (const lane of ['room', 'relay'] as const)
        transport.failed({ ...quota('daily', later), lane });
    star.send(1, [0], 'move');
    await star.idle();
    expect(star.paths()).toEqual(['direct', 'direct']);
    expect(star.seats[0]!.got).toEqual(['1:move']);
  });

  test.each([0, 1])('are made again after seat %i reloads', async (seat) => {
    const star = await Star.of(2);
    star.clock.advance(500);
    star.signals.length = 0;
    await star.reload(seat);
    // A guest cannot know at once that the hub has lost the link.
    star.clock.advance(1_000);
    await star.idle();
    star.clock.advance(500);
    expect(star.paths()).toEqual(['direct', 'direct']);
    expect(star.signals).toHaveLength(4);
    star.send(0, [1], 'one');
    star.send(1, [0], 'two');
    await star.idle();
    expect(star.seats.map(({ got }) => got)).toEqual([['1:two'], ['0:one']]);
    expect(star.rtc.live).toHaveLength(2);
  });

  test('survive a new connection of the hub to the room', async () => {
    const star = await Star.of(2);
    star.clock.advance(500);
    const before = star.rtc.peers.length;
    star.signals.length = 0;
    star.change((view) => ({
      ...view,
      seats: view.seats.map((seat) => ({ ...seat, connection: 2 })),
    }));
    await star.idle();
    star.clock.advance(60_000);
    await star.idle();
    expect(star.paths()).toEqual(['direct', 'direct']);
    // A phone reconnects often. That must not cost the room anything more.
    expect(star.signals).toEqual([]);
    expect(star.rtc.peers).toHaveLength(before);
    expect(star.seats[1]!.links).toEqual(['+0']);
  });

  test('restart ICE when the path is lost, and are replaced after 5 s', async () => {
    const star = await Star.of(2);
    const [guest] = star.rtc.peers.filter((peer) =>
      peer.localDescription?.type.includes('offer'),
    );
    star.rtc.works = false;
    guest!.become('disconnected');
    expect(star.seats[1]!.transport.interrupted(0)).toBe(true);
    star.clock.advance(1_500);
    await star.idle();
    expect(guest!.restarts).toBe(1);
    star.clock.advance(3_499);
    expect(guest!.connectionState).not.toBe('closed');
    star.rtc.works = true;
    star.clock.advance(1);
    expect(guest!.connectionState).toBe('closed');
    expect(star.seats[1]!.transport.path(0)).toBe('connecting');
    star.clock.advance(1_000);
    await star.idle();
    expect(star.paths()).toEqual(['direct', 'direct']);
    expect(star.seats[1]!.links).toEqual(['+0', '-0', '+0']);
  });

  test('do not call the page of a hub that is just being reloaded', async () => {
    const star = await Star.of(2);
    star.clock.advance(500);
    star.signals.length = 0;
    // The browser closes the link of the old page before the room knows of the new one.
    for (const peer of star.rtc.live) peer.channel.onclose?.();
    await star.idle();
    star.clock.advance(300);
    expect(star.signals).toEqual([]);
    await star.reload(0);
    star.clock.advance(500);
    await star.idle();
    expect(star.paths()).toEqual(['direct', 'direct']);
    expect(star.signals).toHaveLength(4);
  });

  test('ask for more of what can wait only while there is room', async () => {
    const star = await Star.of(2);
    star.rtc.drains = false;
    const { transport } = star.seats[0]!;
    let left = 1_000;
    transport.later(1, () => (left-- > 0 ? [item('x'.repeat(8_000))] : null));
    await star.idle();
    expect(left).toBeGreaterThan(980);
    expect(transport.path(1)).toBe('direct');
  });

  test('all get to the other side in the end, also a long log', async () => {
    const star = await Star.of(2);
    let left = 1_000;
    star.seats[0]!.transport.later(1, () =>
      left-- > 0 ? [item('x'.repeat(8_000))] : null,
    );
    await star.idle();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(star.seats[1]!.got).toHaveLength(1_000);
  });

  test('are not made again and again for one guest', async () => {
    const star = await Star.of(2);
    star.clock.advance(500);
    star.signals.length = 0;
    const { transport } = star.seats[0]!;
    for (let count = 0; count < 100; count++)
      transport.signal(1, {
        type: 'description',
        kind: 'offer',
        sdp: `v=0\r\ns=peer1\r\na=x-masa:id${count}.1\r\n`,
      });
    await star.idle();
    expect(star.rtc.peers.length).toBeLessThan(15);
  });

  test('hold back what the other side does not read', async () => {
    const star = await Star.of(2);
    star.rtc.drains = false;
    const { transport } = star.seats[0]!;
    const large = [item('x'.repeat(8_000))];
    for (let count = 0; count < 100; count++)
      transport.send(new Map([[1, large]]));
    const { channel } = star.rtc.peers.at(-1)!;
    expect(channel.largest).toBeLessThan(65_536 + PACKET_BYTES);
    expect(transport.path(1)).toBe('direct');
    // Nobody can catch up with this queue. The link starts again instead.
    for (let count = 0; count < 300; count++)
      transport.send(new Map([[1, large]]));
    expect(transport.path(1)).not.toBe('direct');
  });
});

describe('the relay', () => {
  test('takes over after 10 s without a direct link', async () => {
    const star = await failing(3);
    star.clock.advance(DIRECT_MS - 1);
    expect(star.paths()).toEqual(Array(4).fill('connecting'));
    star.send(1, [0], 'too early');
    await star.idle();
    expect(star.frames).toEqual([]);
    star.clock.advance(1);
    expect(star.paths()).toEqual(Array(4).fill('relay'));
    star.send(0, [1, 2], 'hello');
    star.send(2, [0], 'back');
    await star.idle();
    // One message for both guests.
    expect(star.frames.map(({ from, to }) => `${from}>${to}`).sort()).toEqual([
      '0>255',
      '2>0',
    ]);
    expect(star.seats.map(({ got }) => got)).toEqual([
      ['2:back'],
      ['0:hello'],
      ['0:hello'],
    ]);
  });

  test('gives way when a later direct try succeeds', async () => {
    const star = await failing(2);
    star.clock.advance(DIRECT_MS);
    await star.idle();
    star.rtc.works = true;
    const tries = star.rtc.peers.length;
    star.clock.advance(29_999);
    await star.idle();
    expect(star.rtc.peers).toHaveLength(tries);
    star.clock.advance(1);
    await star.idle();
    expect(star.paths()).toEqual(['direct', 'direct']);
  });

  test('tries direct only three times more by itself', async () => {
    const star = await failing(2);
    for (let step = 0; step < 60; step++) {
      star.clock.advance(5_000);
      await star.idle();
    }
    star.clock.advance(3_600_000);
    await star.idle();
    const offers = star.signals.filter(
      ({ signal }) => signal.type === 'description' && signal.kind === 'offer',
    );
    expect(offers).toHaveLength(4);
    expect(star.paths()).toEqual(['relay', 'relay']);
  });

  test('that is off or used up is reported with its reason', async () => {
    const star = await Star.of(2, { direct: false });
    const [hub] = star.seats;
    const resetAt = star.clock.now() + 60_000;
    star.failure = quota('daily', resetAt);
    star.send(0, [1], 'lost');
    await star.idle();
    expect(hub!.transport.path(1)).toBe('down');
    expect(hub!.transport.obstacle(1)).toEqual({ reason: 'quota', resetAt });
    expect(hub!.links).toEqual(['+1', '-1']);
    // Nothing is sent before the quota is back, whatever the player presses.
    const { length } = star.frames;
    hub!.transport.retry();
    star.send(0, [1], 'lost');
    await star.idle();
    expect(star.frames).toHaveLength(length);
    star.failure = null;
    star.clock.advance(60_000);
    hub!.transport.retry();
    expect(hub!.transport.path(1)).toBe('relay');

    star.failure = quota('room', star.clock.now() + 1);
    star.send(0, [1], 'lost');
    await star.idle();
    expect(hub!.transport.obstacle(1)).toMatchObject({ reason: 'used-up' });
    star.change((view) => ({ ...view, relay: 'off' }));
    star.clock.advance(1);
    expect(hub!.transport.obstacle(1)).toEqual({ reason: 'relay-off' });
  });

  test('stays off when the player does not want it', async () => {
    const star = await Star.of(2, { direct: false, relay: false });
    expect(star.paths()).toEqual(['down', 'down']);
    expect(star.seats[1]!.transport.obstacle(0)).toEqual({
      reason: 'relay-off',
    });
  });

  test('sends the state again after a refused frame, three times at most', async () => {
    const star = await Star.of(2, { direct: false });
    const [hub] = star.seats;
    star.failure = { type: 'error', code: 'offline' };
    star.send(0, [1], 'lost');
    for (let second = 0; second < 10; second++) {
      await star.idle();
      star.clock.advance(1_000);
      star.send(0, [1], 'lost');
    }
    expect(hub!.links).toEqual(['+1', '+1', '+1', '+1']);
  });

  test('uses one frame also when only some guests get something', async () => {
    const star = await Star.of(4, { direct: false });
    star.seats[0]!.transport.send(
      new Map([
        [1, [item('one')]],
        [3, [item('three')]],
      ]),
    );
    await star.idle();
    expect(star.frames).toHaveLength(1);
    expect(star.seats.map(({ got }) => got)).toEqual([
      [],
      ['0:one'],
      [],
      ['0:three'],
    ]);
  });

  test('sends a large message in parts for all, or alone if that takes fewer', async () => {
    const star = await Star.of(4, { direct: false });
    const value = 'x'.repeat(relayPayloadLimit(3));
    star.send(0, [1, 2, 3], value);
    await star.idle();
    expect(star.frames.map(({ to }) => to)).toEqual([255, 255]);
    expect(star.frames.every(({ bytes }) => bytes <= 4_096)).toBe(true);
    expect(star.seats[2]!.got).toEqual(['0:' + value]);
    star.send(0, [1, 2], 'x'.repeat(relayPayloadLimit(1) - 20));
    await star.idle();
    expect(star.frames.slice(2).map(({ to }) => to)).toEqual([1, 2]);
  });

  test('sends what can wait after everything else, and not too much of it', async () => {
    const star = await Star.of(3, { direct: false });
    const { transport } = star.seats[0]!;
    const big = 'x'.repeat(3_000);
    const pulled: number[] = [];
    for (const seat of [1, 2])
      transport.later(seat, () => {
        pulled.push(seat);
        return [item(big)];
      });
    star.send(0, [1, 2], 'move');
    await star.idle();
    expect(star.frames[0]!.to).toBe(255);
    // Both seats get the same share.
    expect(pulled).toHaveLength(40);
    expect(pulled.filter((seat) => seat === 1)).toHaveLength(20);
    star.send(0, [1, 2], 'another move');
    await star.idle();
    expect(star.frames).toHaveLength(42);
    star.clock.advance(59_999);
    await star.idle();
    expect(pulled).toHaveLength(40);
    star.clock.advance(1);
    await star.idle();
    expect(pulled).toHaveLength(80);
  });

  test('keeps a bounded queue, and after that sends the state once', async () => {
    const star = await Star.of(3, { direct: false });
    const { transport, room, links } = star.seats[0]!;
    room.delay = 5_000;
    for (let count = 0; count < 1_000; count++)
      star.send(0, [1], 'x'.repeat(1_000));
    star.send(0, [2], 'move');
    await star.idle();
    expect(star.frames).toEqual([]);
    expect(transport['peers'].get(1)!.queue).toEqual([]);
    expect(links).toEqual(['+1', '+2']);
    room.delay = 0;
    star.clock.advance(5_000);
    await star.idle();
    expect(links).toEqual(['+1', '+2', '+1']);
    expect(star.seats[2]!.got).toEqual(['0:move']);
    expect(star.frames).toHaveLength(1);
    star.send(0, [1], 'state');
    await star.idle();
    expect(star.seats[1]!.got).toEqual(['0:state']);
  });

  test('works again after a reload with a new key', async () => {
    const star = await Star.of(2, { direct: false });
    star.send(0, [1], 'one');
    await star.idle();
    await star.reload(1);
    star.send(0, [1], 'two');
    star.send(1, [0], 'three');
    await star.idle();
    expect(star.seats[1]!.got).toEqual(['0:two']);
    expect(star.seats[0]!.got).toEqual(['1:three']);
  });
});

describe('relay records', () => {
  async function pair() {
    const make = () =>
      crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, [
        'deriveBits',
      ]) as Promise<CryptoKeyPair>;
    const [one, two] = await Promise.all([make(), make()]);
    const raw = async ({ publicKey }: CryptoKeyPair) =>
      Buffer.from(await crypto.subtle.exportKey('raw', publicKey)).toString(
        'hex',
      );
    const context = { room: 'ROOM', epoch: 1, me: 0, peer: 1 };
    const back = { ...context, me: 1, peer: 0 };
    return {
      sender: await relayCipher(context, one, await raw(two)),
      receiver: (change = {}) =>
        raw(one).then((key) => relayCipher({ ...back, ...change }, two, key)),
    };
  }

  test('open once, in order, unchanged and only in their context', async () => {
    const { sender, receiver } = await pair();
    const [first, second] = [
      await sender.seal(item('one'), false),
      await sender.seal(item('two'), true),
    ];
    const normal = await receiver();
    expect(await normal.open(second!, false)).toBeNull();
    const changed = second!.slice();
    changed[changed.length - 1]! ^= 1;
    expect(await normal.open(changed, true)).toBeNull();
    expect(await normal.open(second!, true)).toEqual(item('two'));
    expect(await normal.open(second!, true)).toBeNull();
    expect(await normal.open(first!, false)).toBeNull();
    for (const change of [{ epoch: 2 }, { room: 'OTHER' }, { peer: 2 }])
      expect(await (await receiver(change)).open(first!, false)).toBeNull();
  });
});

describe('packets', () => {
  test('keep items whole and in order within the limit', () => {
    const items = ['a', 'bb', 'ccc', 'dddd'].map(item);
    const packets = pack(items, 9);
    expect(packets.every(({ length }) => length <= 9)).toBe(true);
    expect(packets.flatMap((packet) => unpack(packet)!)).toEqual(items);
  });

  const long = (letter: string, length = 200) => item(letter.repeat(length));

  test('cut a long item, and it is whole again on the other side', () => {
    const items = [item('a'), long('b'), item('c'), long('d', ITEM_BYTES)];
    const packets = pack(items, 1_000);
    expect(packets.every(({ length }) => length <= 1_000)).toBe(true);
    const parts = new Parts();
    expect(packets.flatMap((packet) => parts.take(unpack(packet)!))).toEqual(
      items,
    );
    expect(() => pack([long('e', ITEM_BYTES + 1)], 1_000)).toThrow(RangeError);
  });

  test('never make one item of the parts of two', () => {
    const packets = [
      ...pack([long('a')], 60),
      ...pack([long('b')], 60),
      ...pack([long('c')], 60),
    ];
    const { length } = packets;
    for (let from = 0; from < length; from++)
      for (let to = from + 1; to < length; to++) {
        const parts = new Parts();
        const rest = packets.filter((_, index) => index < from || index >= to);
        for (const whole of rest.flatMap((p) => parts.take(unpack(p)!)))
          expect(new Set(whole).size).toBe(1);
      }
  });

  test('parts that no correct page sends are dropped', () => {
    const parts = new Parts();
    const part = (...bytes: number[]) => new Uint8Array([2, ...bytes]);
    const wrong = [
      part(),
      part(1),
      part(1, 0),
      part(1, 0, 0, 9),
      part(1, 5, 9),
    ];
    expect(parts.take([...wrong, part(2, 0, 2), part(2, 1, 2, 9)])).toEqual([]);
    expect(parts.take([item('fine')])).toEqual([item('fine')]);
  });

  test.each([[[0]], [[0, 0]], [[0, 2, 1]], [[0, 1, 1, 9]]])(
    'refuse wrong lengths: %j',
    (bytes) => expect(unpack(new Uint8Array(bytes))).toBeNull(),
  );
});

/** A table behind NATs that let nothing through. */
const failing = (size: number) => Star.of(size, { works: false });

test('a message longer than a relay frame arrives, and so does the next one', async () => {
  const star = await Star.of(4, { direct: false });
  star.send(0, [1, 2, 3], 'x'.repeat(20_000));
  star.send(0, [1, 2, 3], 'short');
  await star.idle();
  for (const { got } of star.seats.slice(1)) {
    expect(got.map(({ length }) => length)).toEqual([20_002, 7]);
    expect(got[1]).toBe('0:short');
  }
});

test('a frame that cannot be opened does not stop the next one', async () => {
  const star = await Star.of(2, { direct: false });
  const { transport, got } = star.seats[1]!;
  const cipher = transport['cipher'].bind(transport);
  let calls = 0;
  transport['cipher'] = (seat) =>
    ++calls === 1 ? Promise.reject(new Error('No key')) : cipher(seat);
  star.send(0, [1], 'lost');
  await star.idle();
  star.send(0, [1], 'next');
  await star.idle();
  expect(got).toEqual(['0:next']);
});

test('chat fills spare bytes after game items without adding a relay frame', async () => {
  const star = await Star.of(4, { direct: false });
  const hub = star.seats[0]!.transport;
  for (const seat of [1, 2, 3]) {
    expect(hub.chat(seat, item('chat'))).toBe(true);
    expect(hub.chat(seat, item('second'))).toBe(true);
  }
  star.send(0, [1, 2, 3], 'move');
  await star.idle();
  expect(star.frames).toHaveLength(1);
  for (const guest of star.seats.slice(1))
    expect(guest.got).toEqual(['0:move', '0:chat', '0:second']);
});

test('ten idle batches at most, then only spare bytes on a game frame', async () => {
  const star = await Star.of(2, { direct: false });
  const { room, transport } = star.seats[1]!;
  const sent: number[] = [];
  Object.assign(room, {
    sendIdle: (bytes: Uint8Array) => {
      sent.push(bytes[4]!);
      return true;
    },
  });
  for (let i = 0; i < 11; i++) {
    transport.chat(0, item('a'));
    transport.chat(0, item('b'));
    star.clock.advance(450);
    await star.idle();
    await transport['idleBatch'];
  }
  expect(sent).toEqual(Array(10).fill(254));
  expect(star.frames).toHaveLength(0);
  star.send(1, [0], 'game');
  await star.idle();
  expect(star.seats[0]!.got).toEqual(['1:game', '1:a', '1:b']);
});
