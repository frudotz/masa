import { expectTypeOf, test } from 'vitest';
import type { Reducer } from './index';

test('reducers return state and accept the committed event type', () => {
  type Advance = { kind: 'advance'; steps: number };
  expectTypeOf<Reducer<number, Advance>>().toEqualTypeOf<
    (state: number, event: Advance) => number
  >();
});
