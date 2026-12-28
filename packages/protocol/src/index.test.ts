import { expect, test } from 'vitest';
import { hasVersion } from './index';

test('checks the envelope version without coercion or inherited properties', () => {
  expect(hasVersion({ version: 1 }, 1)).toBe(true);
  expect(hasVersion({ version: '1' }, 1)).toBe(false);
  expect(hasVersion(Object.create({ version: 1 }), 1)).toBe(false);
  expect(hasVersion(null, 1)).toBe(false);
});
