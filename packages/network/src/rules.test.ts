import { describe, expect, test } from 'vitest';
import { brokenBuild } from '../test/broken';
import { rules } from '../test/rules';
import { product } from '../test/table';

describe.each(rules)('$name', ({ check, broken }) => {
  test('holds in the product', () => check(product));

  test.each(broken.map((mutations, index) => ({ index, mutations })))(
    'the check notices broken build $index',
    async ({ mutations }) => {
      const lib = await brokenBuild(mutations);
      await expect(check(lib)).rejects.toThrow(/expected/i);
    },
  );
});
