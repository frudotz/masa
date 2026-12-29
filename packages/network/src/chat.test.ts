import { expect, test } from 'vitest';
import * as fc from 'fast-check';
import type { RoomView } from '@masa/lobby';
import { Chat, chatText } from './chat';
import type { Item } from './packet';

const view = (you: number) =>
  ({
    you,
    hub: 0,
    seats: [0, 1, 2].map((seat) => ({
      seat,
      name: 'P' + seat,
      online: true,
      connection: 1,
    })),
    match: { epoch: null },
  }) as unknown as RoomView;
const ok = () => true;

test('only the hub can forward, to current members other than the author', () => {
  const packets = new Map<number, Item>();
  const send = (id: number, item: Item) => !!packets.set(id, item);
  new Chat().accept(view(1), 1, 'hi', 0, send);
  expect([...packets.keys()]).toEqual([0]);
  const wire = packets.get(0)!;
  packets.clear();
  const hub = new Chat();
  expect(hub.accept(view(0), 2, wire, 0, send)).toBeNull();
  expect(hub.accept(view(0), 1, wire, 0, send)?.name).toBe('P1');
  expect([...packets.keys()]).toEqual([2]);
  expect(new Chat().accept(view(2), 1, wire, 0, ok)).toBeNull();
  expect(new Chat().accept(view(2), 0, wire, 0, ok)?.seat).toBe(1);
  const changed = view(2);
  expect(
    new Chat().accept(
      {
        ...changed,
        seats: changed.seats.map((s) => ({ ...s, connection: 2 })),
      },
      0,
      wire,
      0,
      ok,
    ),
  ).toBeNull();
});

test('four lines per ten seconds per seat, and no control characters', () => {
  expect(chatText(' a\u0000\n\u061c\u202e\u2067b ')).toBe('ab');
  expect(chatText('😀'.repeat(200))).toHaveLength(400);
  expect(chatText('a'.repeat(201))).toBeNull();
  const chat = new Chat();
  for (let i = 0; i < 4; i++)
    expect(chat.accept(view(1), 1, 'ok', 0, ok)).toBeTruthy();
  expect(chat.accept(view(1), 1, 'ok', 9999, ok)).toBeNull();
  expect(chat.accept(view(1), 1, 'ok', 10000, ok)).toBeTruthy();
});

test('arbitrary bytes and spoofed authors cannot escape the link or text bounds', () => {
  fc.assert(
    fc.property(
      fc.uint8Array({ maxLength: 1200 }),
      fc.oneof(fc.integer(), fc.integer({ min: 0, max: 3 })),
      fc.oneof(
        fc.string({ maxLength: 450 }),
        fc.integer({ min: 199, max: 402 }).map((length) => 'a'.repeat(length)),
      ),
      (bytes, seat, text) => {
        const chat = new Chat();
        for (const wire of [
          new Uint8Array([3, ...bytes]),
          new TextEncoder().encode(
            '\x03' +
              JSON.stringify([
                seat,
                text,
                [
                  [0, 1],
                  [1, 1],
                  [2, 1],
                ],
              ]),
          ),
        ]) {
          const line = chat.accept(view(0), 1, wire, 0, ok);
          if (line) {
            expect(line.seat).toBe(1);
            expect([...line.text].length).toBeLessThanOrEqual(200);
            expect(chatText(line.text)).toBe(line.text);
          }
        }
      },
    ),
  );
});
