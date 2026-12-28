import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, expect, test } from 'vitest';

let root;
let dist;

function runBudgetCheck() {
  const script = fileURLToPath(new URL('./check-bundle.mjs', import.meta.url));
  return spawnSync(process.execPath, [script], { cwd: root, encoding: 'utf8' });
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'masa-bundle-'));
  dist = join(root, 'apps/web/dist');
  mkdirSync(join(dist, '.vite'), { recursive: true });
  writeFileSync(
    join(dist, '.vite/manifest.json'),
    JSON.stringify({
      'index.html': {
        isEntry: true,
        file: 'index.js',
        assets: ['catalog.webp'],
      },
      '../../games/demo/index.ts': { isDynamicEntry: true, file: 'game.js' },
    }),
  );
  writeFileSync(
    join(dist, '.vite/budget-modules.json'),
    JSON.stringify({
      'index.js': [],
      'game.js': ['games/demo/index.ts'],
    }),
  );
  for (const file of ['index.html', 'index.js', 'catalog.webp', 'game.js']) {
    writeFileSync(join(dist, file), 'bundle contents');
  }
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

test.each([
  ['index.js', 180, 'First-route JavaScript (gzip)'],
  ['catalog.webp', 350, 'Catalog and critical assets'],
  ['game.js', 150, 'Game demo (gzip)'],
])('rejects %s when it exceeds the %d KiB budget', (file, budget, label) => {
  writeFileSync(join(dist, file), randomBytes((budget + 1) * 1024));
  const result = runBudgetCheck();
  expect(result.status).toBe(1);
  expect(result.stdout).toContain(label);
});

test('passes when route, catalog and game are within their budgets', () => {
  const result = runBudgetCheck();
  expect(result.status).toBe(0);
  expect(result.stdout).toContain('Game demo (gzip)');
});
