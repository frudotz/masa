import * as fc from 'fast-check';
import { afterAll, afterEach, beforeAll, expect, test } from 'vitest';
import {
  encodeRelay,
  parseRelay,
  RELAY_BROADCAST,
} from '../../packages/protocol/src/relay';
import { startLab } from '../../workers/signaling/test/lab';
import type { Lab } from '../../workers/signaling/test/lab';
import { FakeRtc } from '../../packages/network/test/rtc';
import { play, Player, playing } from '../../packages/network/test/service';

/**
 * Hostile input against a room and a match that are in use. Afterwards both must still work. What
 * each parser refuses by itself is tested next to it; here the real messages of a real match are
 * damaged, repeated, mixed up and sent to the wrong place.
 * Commands and requests of the service are in workers/signaling/src/input.test.ts.
 */
const SEED = 20261228;
const TEN_MINUTES = 600_000;

let lab: Lab;
beforeAll(async () => {
  lab = await startLab();
});
afterAll(() => lab.stop());
afterEach(async () => {
  for (const { session } of Player.all.splice(0)) session.close();
  await lab.advance(86_400_000);
});

const sample = <T>(arbitrary: fc.Arbitrary<T>, count: number) =>
  fc.sample(arbitrary, { numRuns: count, seed: SEED });

const damage = fc.record({
  kind: fc.constantFrom('cut', 'flip', 'insert', 'double', 'swap'),
  at: fc.nat(),
  byte: fc.integer({ min: 1, max: 255 }),
});
type Damage = typeof damage extends fc.Arbitrary<infer T> ? T : never;
/** One small change of real bytes, which gets deeper into a parser than random ones. */
function damaged(
  bytes: Uint8Array,
  { kind, at, byte }: Damage,
): Uint8Array<ArrayBuffer> {
  const index = at % bytes.length;
  const copy = bytes.slice();
  switch (kind) {
    case 'cut':
      return copy.slice(0, index);
    case 'flip':
      copy[index]! ^= byte;
      return copy;
    case 'insert':
      return Uint8Array.from([
        ...copy.subarray(0, index),
        byte,
        ...copy.subarray(index),
      ]);
    case 'double':
      return Uint8Array.from([...copy, ...copy.subarray(index)]);
    default:
      return Uint8Array.from([
        ...copy.subarray(index),
        ...copy.subarray(0, index),
      ]);
  }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
const finish = async (players: readonly Player[]) => {
  await play(players);
  const results = players.map(({ now }) => now.match!.result);
  expect(results[0]).not.toBeNull();
  for (const result of results) expect(result).toEqual(results[0]);
  for (const { now } of players) expect(now.match!.problem).toBeNull();
};

/** The two ends of every open link. */
const channels = (rtc: FakeRtc) => rtc.live.map(({ channel }) => channel);
const inject = (rtc: FakeRtc, packets: readonly Uint8Array[]) => {
  for (const { onmessage } of channels(rtc))
    for (const packet of packets) onmessage?.({ data: packet.slice().buffer });
};

test.each([2, 3])(
  'a direct match of %i seats survives damaged, old, foreign and mixed up packets',
  async (size) => {
    const foreign = new FakeRtc();
    const others = await playing(lab, size, { rtc: foreign.port });
    await play(others, 3);
    const rtc = new FakeRtc();
    const players = await playing(lab, size, { rtc: rtc.port });
    await play(players, 2);

    const real = channels(rtc).flatMap(({ sent }) => sent);
    const strange = channels(foreign).flatMap(({ sent }) => sent);
    expect(real.length).toBeGreaterThan(size);
    const changes = await sample(fc.tuple(fc.nat(), damage), 60);
    inject(
      rtc,
      changes.map(([at, change]) => damaged(real[at % real.length]!, change)),
    );
    await settle();
    await play(players, 1);
    // Everything again, last first, and at the seat that sent it as well.
    inject(rtc, [...real].reverse());
    inject(rtc, strange);
    await settle();
    await finish(players);
  },
);

test('a packet over the limit costs the link only, and the match goes on', async () => {
  const rtc = new FakeRtc();
  const players = await playing(lab, 2, { rtc: rtc.port });
  await play(players, 2);
  const links = rtc.peers.length;
  channels(rtc)[0]!.onmessage!({ data: new ArrayBuffer(1 << 20) });
  for (const { clock } of players) clock.skip(1_000);
  await finish(players);
  expect(rtc.peers.length).toBeGreaterThan(links);
});

test('a relayed match survives damaged, repeated and foreign frames of a member', async () => {
  const others = await playing(lab, 2);
  await play(others, 2);
  const players = await playing(lab, 2);
  await play(players, 2);
  const [host, guest] = players as [Player, Player];
  const own = guest.net.state.frames.slice();
  const strange = others[1]!.net.state.frames.slice();
  expect(own.length).toBeGreaterThan(1);

  const socket = guest.session['client']!['socket'] as unknown as {
    send(data: Uint8Array): void;
  };
  const changes = await sample(fc.tuple(fc.nat(), damage), 40);
  const broken = changes
    .map(([at, change]) => damaged(own[at % own.length]!, change))
    .filter((bytes) => bytes.length > 0);
  const refused = broken.filter((bytes) => !parseRelay(bytes)).slice(0, 8);
  const passed = broken.filter((bytes) => parseRelay(bytes)).slice(0, 8);
  expect(refused.length).toBeGreaterThan(3);
  expect(passed.length).toBeGreaterThan(3);
  for (const bytes of [...refused, ...passed, ...own, ...strange.slice(0, 5)])
    socket.send(bytes);
  const first = parseRelay(own[0]!)!;
  // To itself, and to everybody with one record too many.
  socket.send(encodeRelay({ ...first, to: 1 }));
  socket.send(
    encodeRelay({
      ...first,
      to: RELAY_BROADCAST,
      records: [first.records[0]!, first.records[0]!],
    }),
  );
  await settle();
  expect(host.now.match!.problem).toBeNull();
  await lab.advance(TEN_MINUTES);
  for (const { clock } of players) clock.skip(TEN_MINUTES);
  await finish(players);
});
