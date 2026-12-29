import { expect, expectTypeOf, test } from 'vitest';
import { defaultsOf, readOptions } from './index';
import type { Reducer } from './index';

test('reducers return state and accept the committed event type', () => {
  type Advance = { kind: 'advance'; steps: number };
  expectTypeOf<Reducer<number, Advance>>().toEqualTypeOf<
    (state: number, event: Advance) => number
  >();
});

const known = [
  { id: 'form', values: ['plain', 'pairs'], default: 'plain' },
  { id: 'hands', values: [5, 11], default: 11 },
];
test('options are read whole and in one order, or not at all', () => {
  expect(defaultsOf(known)).toEqual({ form: 'plain', hands: 11 });
  expect(defaultsOf([])).toEqual({});
  const read = readOptions(known, { hands: 5, form: 'pairs' })!;
  expect(Object.entries(read)).toEqual([
    ['form', 'pairs'],
    ['hands', 5],
  ]);
  for (const bad of [
    null,
    undefined,
    'pairs',
    ['pairs', 5],
    {},
    { form: 'pairs' },
    { form: 'pairs', hands: 5, extra: 1 },
    { form: 'pairs', hand: 5 },
    { form: 'pairs', hands: '5' },
    { form: 'pairs', hands: 7 },
    { form: undefined, hands: 5 },
    Object.create({ form: 'pairs', hands: 5 }),
  ])
    expect(readOptions(known, bad)).toBeNull();
  expect(readOptions([], {})).toEqual({});
  expect(readOptions([], { form: 'pairs' })).toBeNull();
});
