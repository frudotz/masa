import { expect, test } from 'vitest';
import { focusOutlineOffset } from './index';

test('focus outline offset is positive and follows the root font size', () => {
  expect(focusOutlineOffset).toMatch(/^\d+(?:\.\d+)?rem$/);
  expect(Number.parseFloat(focusOutlineOffset)).toBeGreaterThan(0);
});
