import { expect, test } from 'vitest';
import { messages } from './index';

test('translations cover the same keys and are nonempty in both locales', () => {
  expect(Object.keys(messages.en)).toEqual(Object.keys(messages.tr));
  for (const locale of Object.values(messages)) {
    for (const value of Object.values(locale))
      expect(value.trim()).not.toBe('');
  }
});
