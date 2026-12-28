import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['{apps,packages,workers,games,scripts}/**/*.test.{ts,mjs}'],
  },
});
