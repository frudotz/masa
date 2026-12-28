import { describe, expect, test } from 'vitest';
import { startLab } from '../test/lab';
import { rules } from '../test/rules';

describe.each(rules)('$name', ({ check, broken }) => {
  test('holds', async () => {
    const lab = await startLab();
    try {
      await check(lab);
    } finally {
      await lab.stop();
    }
  }, 20_000);

  test.each(broken.map((mutations, index) => ({ index, mutations })))(
    'the check notices broken build $index',
    async ({ mutations }) => {
      const lab = await startLab({ mutations });
      try {
        // An assertion of the check itself, not a timeout or a crash of the test.
        await expect(check(lab)).rejects.toHaveProperty(
          'name',
          'AssertionError',
        );
      } finally {
        await lab.stop();
      }
    },
    20_000,
  );
});
