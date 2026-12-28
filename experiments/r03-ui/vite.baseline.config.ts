import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  root: resolve(import.meta.dirname, 'baseline'),
  base: '/',
  build: {
    outDir: resolve(import.meta.dirname, 'dist/baseline'),
    emptyOutDir: true,
    target: 'es2022',
    sourcemap: false,
    modulePreload: {
      polyfill: false
    }
  }
});
