import { expect, test } from 'vitest';
import { testSeeds } from './index';

test('fixtures include both boundaries of the unsigned 32-bit seed range', () => {
  expect(Math.min(...testSeeds)).toBe(0);
  expect(Math.max(...testSeeds)).toBe(2 ** 32 - 1);
  expect(new Set(testSeeds).size).toBe(testSeeds.length);
});
