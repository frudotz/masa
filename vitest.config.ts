import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Property tests with 1,000 runs share a small CI machine with all other files.
    testTimeout: 30_000,
    include: ['{apps,packages,workers,games,scripts,tests}/**/*.test.{ts,mjs}'],
  },
});
