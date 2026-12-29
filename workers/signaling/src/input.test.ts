import * as fc from 'fast-check';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { startLab } from '../test/lab';
import type { Client, Lab } from '../test/lab';

/** Damaged forms of real commands and requests. A fixed seed makes every run the same. */
const SEED = 20261228;
/** A seat that sends more wrong messages than 20 in ten minutes loses its connection. */
const FAULTS = 19;
const TEN_MINUTES = 600_000;

let lab: Lab;
beforeAll(async () => {
  lab = await startLab();
});
afterAll(() => lab.stop());

const sample = <T>(arbitrary: fc.Arbitrary<T>, count: number) =>
  fc.sample(arbitrary, { numRuns: count, seed: SEED });

const hash = 'a'.repeat(64);
const commands: readonly object[] = [
  { type: 'register', signingKey: '04' + '1'.repeat(128), relayKey: null },
  { type: 'description', to: 1, kind: 'offer', sdp: 'v=0\r\n' },
  {
    type: 'candidates',
    to: 1,
    candidates: [
      { candidate: 'candidate:1', sdpMid: '0', sdpMLineIndex: null },
    ],
  },
  { type: 'admit', knock: 'A'.repeat(22), accept: true },
  { type: 'kick', seat: 1 },
  { type: 'lock', locked: true },
  { type: 'next' },
  { type: 'state', match: 'A'.repeat(16) },
  { type: 'missing', seat: 1 },
  { type: 'remove', seat: 1 },
];
/** A known command with one field that is missing, too much or never allowed, or any other JSON. */
const wrong = fc.oneof(
  { weight: 1, arbitrary: fc.json({ maxDepth: 3 }) },
  {
    weight: 5,
    arbitrary: fc
      .tuple(
        fc.constantFrom(...commands),
        fc.nat(),
        fc.oneof(
          fc.constantFrom(undefined, -1, 1.5, 1e300, '\0'),
          fc.jsonValue({ maxDepth: 1 }).map((value) => [value]),
        ),
        fc.boolean(),
      )
      .map(([command, at, value, more]) => {
        const keys = Object.keys(command);
        const key = more ? '__proto__x' : keys[at % keys.length]!;
        return JSON.stringify({ ...command, [key]: more ? 1 : value });
      }),
  },
);

test('commands with a wrong field change nothing, and the room still works', async () => {
  const { room, seats } = await lab.table(2);
  const [owner, guest] = seats as [Client, Client];
  const before = (await lab.room(room)).rows;
  const messages = await sample(wrong, 200);
  for (const [index, text] of messages.entries()) {
    if (index % FAULTS === 0) await lab.advance(TEN_MINUTES);
    expect(await owner.refusal(text), text).toBe('format');
  }
  expect((await lab.room(room)).rows).toEqual(before);
  owner.send({ type: 'lock', locked: true });
  await guest.until((view) => view.locked);
});

test('damaged requests are refused as such, whatever is in them', async () => {
  const { room, secret, seats } = await lab.table(2);
  const guest = { name: 'Guest', resume: hash };
  const bodies: Record<string, object> = {
    '/v1/create': guest,
    '/v1/join': { room, secret, ...guest },
    '/v1/knock': { code: 'A'.repeat(8), ...guest },
    '/v1/resume': { room, current: 'A'.repeat(43), next: hash },
  };
  const before = (await lab.room(room)).rows;
  const changes = await sample(
    fc.tuple(fc.nat(), fc.jsonValue({ maxDepth: 2 }), fc.boolean()),
    12,
  );
  const requests = Object.entries(bodies).flatMap(([path, body]) =>
    changes.map(([at, value, cut]) => {
      const keys = Object.keys(body);
      const text = JSON.stringify({
        ...body,
        [keys[at % keys.length]!]: [value],
      });
      return { path, text: cut ? text.slice(0, at % text.length) : text };
    }),
  );
  for (const { path, text } of requests) {
    const { status } = await lab.post(path, text);
    expect([400, 403], `${path} ${text}`).toContain(status);
  }
  expect((await lab.room(room)).rows).toEqual(before);
  seats[0]!.send({ type: 'lock', locked: true });
  await seats[1]!.until((view) => view.locked);
});
