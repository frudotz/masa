import { expect, test } from 'vitest';
import {
  encodeRelay,
  parseRelay,
  RELAY_BROADCAST,
  RELAY_FRAME_LIMIT,
  RELAY_SEATS,
  relayPayloadLimit,
} from './relay';

test.each([1, 2, 3, 4, 5])(
  'a full broadcast to %i guests round-trips from the last seat',
  (guests) => {
    const payload = relayPayloadLimit(guests);
    if (guests === 5) expect(payload).toBe(788);
    const frame = {
      epoch: 1,
      from: RELAY_SEATS - 1,
      to: RELAY_BROADCAST,
      records: Array.from({ length: guests }, (_, index) =>
        new Uint8Array(payload + 28).fill(index),
      ),
    };
    const bytes = encodeRelay(frame);
    expect(bytes.length).toBeLessThanOrEqual(RELAY_FRAME_LIMIT);
    expect(bytes.length + guests).toBeGreaterThan(RELAY_FRAME_LIMIT);
    expect(parseRelay(bytes)).toEqual(frame);
  },
);
