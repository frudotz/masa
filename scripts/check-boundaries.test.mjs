import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { checkBoundaries } from './check-boundaries.mjs';

let root;

function write(file, content) {
  const path = join(root, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'masa-boundaries-'));
  write('games/alpha/package.json', '{"name":"@masa/alpha"}');
  write('games/beta/package.json', '{"name":"@masa/beta"}');
  write('games/beta/src/index.ts', 'export const rule = true');
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

test.each([
  [
    'packages/game-sdk/src/violation.ts',
    'import "svelte"',
    'forbidden core import',
  ],
  [
    'packages/game-engine/src/violation.ts',
    'import "@masa/network"',
    'forbidden core import',
  ],
  [
    'packages/game-engine/src/violation.ts',
    'export * from "../../network/src/index"',
    'forbidden core import',
  ],
  [
    'packages/game-engine/src/violation.ts',
    'import type { Env } from "cloudflare:workers"',
    'forbidden core import',
  ],
  [
    'packages/game-sdk/src/violation.ts',
    'export const node = document.body',
    'document',
  ],
  [
    'packages/game-sdk/src/violation.ts',
    'export const now = Date.now()',
    'Date',
  ],
  [
    'packages/game-engine/src/violation.ts',
    'export const value = Math.random()',
    'deterministic Math',
  ],
  [
    'packages/game-engine/src/violation.ts',
    'export const value = Math["random"]()',
    'deterministic Math',
  ],
  [
    'packages/game-sdk/src/violation.ts',
    'import(someSpecifier)',
    'static strings',
  ],
  [
    'games/alpha/src/violation.ts',
    'export * from "../../beta/src/index"',
    'another game',
  ],
  [
    'games/alpha/src/Violation.svelte',
    '<script>import("@masa/beta")</script>',
    'another game',
  ],
  [
    'games/alpha/src/violation.ts',
    'import.meta.glob("../../beta/*")',
    'enumerated explicitly',
  ],
  [
    'games/alpha/package.json',
    '{"name":"alpha","dependencies":{"beta":"npm:@masa/beta@1.0.0"}}',
    'forbidden dependency',
  ],
])('rejects the planted violation in %s (%s)', (file, source, expected) => {
  write(file, source);
  expect(checkBoundaries(root)).toEqual([expect.stringContaining(expected)]);
});

test('allows the engine to use the SDK, deterministic Math, and own game imports', () => {
  write(
    'packages/game-engine/src/index.ts',
    'import type { Reducer } from "@masa/game-sdk"; export const ceil = Math.ceil;',
  );
  write('games/beta/src/rules.ts', 'export { rule } from "./index"');
  expect(checkBoundaries(root)).toEqual([]);
});

test('rejects a game declared through a workspace dependency alias', () => {
  write(
    'games/alpha/package.json',
    '{"name":"alpha","dependencies":{"beta":"workspace:@masa/beta@*"}}',
  );
  expect(checkBoundaries(root)).toEqual([
    expect.stringContaining('forbidden dependency'),
  ]);
});

test('the boundary command exits unsuccessfully on a planted nondeterministic reducer', () => {
  write(
    'packages/game-engine/src/planted.ts',
    'export const roll = () => Math.random();',
  );
  const script = fileURLToPath(
    new URL('./check-boundaries.mjs', import.meta.url),
  );
  const result = spawnSync(process.execPath, [script], {
    cwd: root,
    encoding: 'utf8',
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('packages/game-engine/src/planted.ts:1');
});

test('production core files cannot reach test tooling through a relative import', () => {
  write('packages/game-sdk/src/index.ts', 'import "./index.test";');
  write(
    'packages/game-sdk/src/index.test.ts',
    'import { test } from "vitest";',
  );
  expect(checkBoundaries(root)).toEqual([
    expect.stringContaining('forbidden core import'),
  ]);
});
