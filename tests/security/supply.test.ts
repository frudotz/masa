import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32 } from 'node:zlib';
import { afterEach, beforeEach, expect, test } from 'vitest';

/** R-04 C-01 and C-02: the checks of the supply chain fail on something that was planted. */
const root = fileURLToPath(new URL('../..', import.meta.url));
let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'masa-supply-'));
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

test('the secret scan finds a planted key', () => {
  copyFileSync(join(root, '.secretlintrc.json'), join(folder, 'rules.json'));
  const scan = (text: string) => {
    writeFileSync(join(folder, 'planted.ts'), text);
    return spawnSync(
      process.execPath,
      [
        join(root, 'node_modules/secretlint/bin/secretlint.js'),
        '--secretlintrc',
        join(folder, 'rules.json'),
        '--no-glob',
        join(folder, 'planted.ts'),
      ],
      { cwd: root, encoding: 'utf8' },
    );
  };
  expect(scan('export const key = 1;\n').status).toBe(0);
  // Made here, or the scan of this repository would find it. The rule checks the sum at the end.
  const body = 'k3J9sQ7xWm2ZpL8vT4bN6hYcR1dF5g';
  const digits =
    '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  let sum = '';
  for (let rest = crc32(body); rest > 0; rest = Math.floor(rest / 62))
    sum = digits[rest % 62]! + sum;
  const planted = 'ghp_' + body + sum.padStart(6, '0');
  const { status, stdout } = scan(`export const key = '${planted}';\n`);
  expect(status).toBe(1);
  expect(stdout).toMatch(/github/i);
});

test('an install stops when the lockfile does not fit package.json', () => {
  const { packageManager } = JSON.parse(
    readFileSync(join(root, 'package.json'), 'utf8'),
  ) as { packageManager: string };
  writeFileSync(
    join(folder, 'package.json'),
    JSON.stringify({ packageManager, dependencies: { planted: '1.0.0' } }),
  );
  writeFileSync(
    join(folder, 'pnpm-lock.yaml'),
    "lockfileVersion: '9.0'\nimporters:\n  .: {}\n",
  );
  const { status, stdout, stderr } = spawnSync(
    'corepack',
    ['pnpm', 'install', '--frozen-lockfile', '--offline'],
    { cwd: folder, encoding: 'utf8' },
  );
  expect(status).not.toBe(0);
  expect(stdout + stderr).toContain('OUTDATED_LOCKFILE');
});

test('no workflow gives a pull request of a fork a secret or a right to write', () => {
  const workflows = join(root, '.github/workflows');
  const files = readdirSync(workflows);
  expect(files.length).toBeGreaterThan(0);
  for (const file of files) {
    const text = readFileSync(join(workflows, file), 'utf8');
    if (!/^\s*pull_request/m.test(text)) continue;
    expect(text, file).not.toMatch(
      /pull_request_target|workflow_run|secrets\.|secrets:|: write|write-all/,
    );
    expect(text, file).toMatch(/^permissions:\n {2}contents: read$/m);
    expect(text, file).not.toMatch(/persist-credentials: true/);
  }
});
