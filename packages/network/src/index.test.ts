import { expect, test } from 'vitest';
import { encodeMessage } from './index';

test('serializes the protocol envelope for a text transport', () => {
  expect(encodeMessage({ version: 1, payload: { ready: true } })).toBe(
    '{"version":1,"payload":{"ready":true}}',
  );
});
