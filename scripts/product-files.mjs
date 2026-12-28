import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const productDirectories = '{apps,packages,workers,games}';
export const sourceExtensions = '{ts,tsx,cts,mts,js,jsx,cjs,mjs,svelte}';

export function files(root, patterns) {
  return globSync(patterns, {
    cwd: root,
    exclude: ['**/node_modules/**', '**/dist/**', '**/coverage/**'],
  }).sort();
}

export function read(root, file) {
  return readFileSync(join(root, file), 'utf8');
}
