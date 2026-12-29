import { expect, test } from 'vitest';
import { hasName } from './name';

test.each(['', '   ', '\u200b', '\u200b \u2060', '\t\n', '\u202e'])(
  'nobody could see the name %j',
  (name) => expect(hasName(name)).toBe(false),
);
test.each(['Ada', ' İ ', '😀', 'دانا', '\u200fدانا', '.'])(
  'the name %j is one',
  (name) => expect(hasName(name)).toBe(true),
);
