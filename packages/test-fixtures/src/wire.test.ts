import * as fc from 'fast-check';
import { beforeAll, expect, test } from 'vitest';
import { canonicalBytes } from '@masa/game-engine';
import {
  encodeRelay,
  encodeWire,
  parseRelay,
  parseWire,
  RELAY_FRAME_LIMIT,
  relayPayloadLimit,
  WIRE_LIMITS,
} from '@masa/protocol';
import type { WireMessage } from '@masa/protocol';
import { wireExamples } from './index';
import { settings, sha256 } from './test-support.test-helper';

let examples: Readonly<Record<string, WireMessage>>;
beforeAll(async () => {
  examples = await wireExamples(sha256);
});
const utf8 = (text: string) => new TextEncoder().encode(text);
const wire = (payload: unknown) => canonicalBytes({ version: 1, payload });
type Fields = Record<string, unknown>;

function mutations(message: WireMessage): Fields[] {
  const signed = 'body' in message;
  const target = (signed ? message.body : message) as unknown as Fields;
  const wrap = (fields: Fields): Fields =>
    signed ? { ...message, body: fields } : fields;
  const result = [
    wrap({ ...target, extra: 1 }),
    wrap({ ...target, kind: 'UNKNOWN' }),
    ...(signed
      ? [
          { ...message, sig: 'AB'.repeat(64) },
          { ...message, sig: 'ab' },
        ]
      : []),
  ];
  for (const key of Object.keys(target)) {
    const rest = { ...target };
    delete rest[key];
    result.push(wrap(rest));
    // Game payloads are opaque here. The game module validates them.
    if (!['payload', 'layout'].includes(key))
      result.push(wrap({ ...target, [key]: { wrong: true } }));
  }
  return result;
}

test('every message kind has a valid example and rejects invalid ones', () => {
  expect(Object.keys(examples)).toHaveLength(22);
  for (const [kind, message] of Object.entries(examples)) {
    expect(parseWire(encodeWire(message))?.payload, kind).toEqual(message);
    for (const invalid of mutations(message))
      expect(
        parseWire(wire(invalid)),
        kind + JSON.stringify(invalid),
      ).toBeNull();
  }
});

test('envelope is strict about version, form and duplicate or unsafe keys', () => {
  const sync = examples.SYNC!;
  const text = new TextDecoder().decode(encodeWire(sync));
  expect(parseWire(utf8(text))).not.toBeNull();
  for (const source of [
    '',
    ' ' + text,
    '\ufeff' + text,
    text + '\n',
    text.replace('"version":1', '"version":2'),
    text.replace('"version":1', '"version":1.0'),
    text.replace('"version":1', '"version":1,"version":1'),
    text.replace('"version":1', '"version":1,"__proto__":{}'),
    text.replace('"epoch":1', '"epoch":1e0'),
    text.replace('"epoch":1', '"epoch":-0'),
    text.replace('"epoch":1', '"epoch":4294967296'),
  ])
    expect(parseWire(utf8(source)), source.slice(0, 80)).toBeNull();
  expect(parseWire(Uint8Array.of(0xff, 0xfe))).toBeNull();
  for (const key of ['__proto__', 'constructor', 'prototype']) {
    const view = examples.VIEW as Extract<WireMessage, { kind: 'VIEW' }>;
    const source = new TextDecoder()
      .decode(encodeWire({ ...view, payload: { key: 1 } }))
      .replace('"key":1', JSON.stringify(key) + ':1');
    expect(parseWire(utf8(source))).toBeNull();
  }
  expect(({} as Fields).wrong).toBeUndefined();
});

test('size, depth, string, field and node limits hold', () => {
  const view = examples.VIEW as Extract<WireMessage, { kind: 'VIEW' }>;
  const accepts = (payload: unknown) =>
    parseWire(wire({ ...view, payload })) !== null;
  const nested = (depth: number) =>
    JSON.parse('['.repeat(depth) + ']'.repeat(depth)) as unknown;
  expect(accepts(nested(WIRE_LIMITS.depth - 2))).toBe(true);
  expect(accepts(nested(WIRE_LIMITS.depth - 1))).toBe(false);
  expect(accepts('x'.repeat(WIRE_LIMITS.string))).toBe(true);
  expect(accepts('x'.repeat(WIRE_LIMITS.string + 1))).toBe(false);
  const fields = (count: number) =>
    Object.fromEntries(Array.from({ length: count }, (_, i) => ['k' + i, 0]));
  expect(accepts(fields(WIRE_LIMITS.fields))).toBe(true);
  expect(accepts(fields(WIRE_LIMITS.fields + 1))).toBe(false);
  const wide = Array.from({ length: 50 }, () => Array(50).fill(0));
  expect(accepts(wide)).toBe(false);
  expect(accepts(Array(4).fill('x'.repeat(4_000)))).toBe(false);
  // Oversized hostile input is refused before it is decoded.
  expect(parseWire(new Uint8Array(20_000_000).fill(91))).toBeNull();
});

test('hostile bytes never throw and accepted bytes are canonical', async () => {
  const samples = Object.values(examples).map(encodeWire);
  const mutated = fc
    .tuple(
      fc.constantFrom(...samples),
      fc.array(fc.tuple(fc.nat(), fc.nat(255)), { minLength: 1, maxLength: 4 }),
      fc.nat(),
    )
    .map(([source, edits, cut]) => {
      const bytes = source.slice(
        0,
        cut % 3 === 0 ? cut % source.length : undefined,
      );
      for (const [at, value] of edits)
        if (bytes.length > 0) bytes[at % bytes.length] = value;
      return bytes;
    });
  const noise = fc.uint8Array({ maxLength: 400 });
  const json = fc
    .json({ maxDepth: 8 })
    .map((source) => utf8('{"payload":' + source + ',"version":1}'));
  await fc.assert(
    fc.property(fc.oneof(mutated, noise, json), (input) => {
      const bytes = Uint8Array.from(input);
      const parsed = parseWire(bytes);
      if (parsed) {
        expect(encodeWire(parsed.payload)).toEqual(bytes);
        expect(Object.isFrozen(parsed.payload)).toBe(true);
      }
      expect(({} as Fields).polluted).toBeUndefined();
    }),
    { ...settings, numRuns: 10_000 },
  );
});

test('relay frames round-trip within 4 KiB and hostile frames never throw', async () => {
  const record = fc.uint8Array({ minLength: 28, maxLength: 1_300 });
  const frame = fc.oneof(
    fc.record({
      epoch: fc.integer({ min: 1, max: 0xffff_ffff }),
      from: fc.constantFrom(0, 1, 2, 3, 255),
      to: fc.constant(255),
      records: fc.array(record, { minLength: 1, maxLength: 3 }),
    }),
    fc.record({
      epoch: fc.integer({ min: 1, max: 0xffff_ffff }),
      from: fc.constantFrom(0, 1),
      to: fc.constantFrom(2, 3),
      records: fc.array(record, { minLength: 1, maxLength: 1 }),
    }),
  );
  await fc.assert(
    fc.property(frame, (value) => {
      const bytes = encodeRelay(value);
      expect(bytes.length).toBeLessThanOrEqual(RELAY_FRAME_LIMIT);
      expect(parseRelay(bytes)).toEqual(value);
      expect(parseRelay(bytes.subarray(0, bytes.length - 1))).toBeNull();
    }),
    settings,
  );
  await fc.assert(
    fc.property(fc.uint8Array({ maxLength: 5_000 }), (bytes) => {
      const parsed = parseRelay(bytes);
      if (parsed) expect(encodeRelay(parsed)).toEqual(Uint8Array.from(bytes));
    }),
    { ...settings, numRuns: 5_000 },
  );
  for (const count of [1, 2, 3, 5]) {
    const bytes = encodeRelay({
      epoch: 1,
      from: 0,
      to: 255,
      records: Array.from(
        { length: count },
        () => new Uint8Array(relayPayloadLimit(count) + 28),
      ),
    });
    expect(bytes.length).toBeLessThanOrEqual(RELAY_FRAME_LIMIT);
    expect(bytes.length).toBeGreaterThan(RELAY_FRAME_LIMIT - 3);
  }
});
