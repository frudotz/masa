import * as fc from 'fast-check';
import { expect, test } from 'vitest';
import { replay } from './index';

test('replay applies every event in order and preserves the initial state for empty logs', async () => {
  await fc.assert(
    fc.property(fc.array(fc.string()), (events) => {
      expect(replay((state, event) => state + event, 'initial', events)).toBe(
        'initial' + events.join(''),
      );
    }),
    { numRuns: 1_000 },
  );
});
