import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { checkZeroCost, validateWrangler } from './check-zero-cost.mjs';

let root;
const configPath = 'workers/signaling/wrangler.jsonc';
const freeWorker = {
  name: 'signaling',
  main: 'src/index.ts',
  durable_objects: { bindings: [{ name: 'ROOM', class_name: 'Room' }] },
  migrations: [{ tag: 'v1', new_sqlite_classes: ['Room'] }],
};

function write(file, content) {
  const path = join(root, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(
    path,
    typeof content === 'string' ? content : JSON.stringify(content),
  );
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'masa-zero-cost-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

test.each([
  [{ kv_namespaces: [] }, 'kv_namespaces'],
  [{ r2_buckets: [] }, 'r2_buckets'],
  [{ d1_databases: [] }, 'd1_databases'],
  [{ queues: { producers: [] } }, 'queues'],
  [{ services: [] }, 'services'],
  [{ unsafe: { bindings: [] } }, 'unsafe'],
  [{ vars: { BINDING: 'value' } }, 'vars'],
  [{ vars: { RELAY: { nested: true } } }, 'vars must be strings'],
  [{ vars: { ACCOUNT_SHARE: '2' } }, 'vars.ACCOUNT_SHARE'],
  [{ vars: { ACCOUNT_SHARE: '0.00' } }, 'vars.ACCOUNT_SHARE'],
  [{ vars: { ACCOUNT_SHARE: '' } }, 'vars.ACCOUNT_SHARE'],
  [{ observability: { enabled: true } }, 'observability must be off'],
  [{ observability: {} }, 'observability must be off'],
  [
    { observability: { enabled: false, logs: { enabled: true } } },
    'observability.logs',
  ],
  [{ logpush: true }, 'logpush'],
  [{ tail_consumers: [] }, 'tail_consumers'],
  [{ analytics_engine_datasets: [] }, 'analytics_engine_datasets'],
  [{ usage_model: 'unbound' }, 'usage_model'],
  [{ limits: { cpu_ms: 50 } }, 'limits'],
  [{ triggers: { crons: ['* * * * *'] } }, 'Cron is outside the allowlist'],
  [
    { assets: { directory: './dist', run_worker_first: true } },
    'run_worker_first',
  ],
  [
    { assets: { directory: './dist', run_worker_first: ['/static/*'] } },
    'run_worker_first',
  ],
  [{ assets: { directory: './dist', other_binding: 'BAD' } }, 'other_binding'],
  [
    { route: { pattern: 'example.invalid', custom_domain: true } },
    'wrangler.route',
  ],
  [{ routes: ['example.invalid/*'] }, 'wrangler.routes'],
  [{ custom_domains: ['example.invalid'] }, 'custom_domains'],
  [{ env: { staging: { r2_buckets: [] } } }, 'wrangler.env'],
  [{ migrations: [{ tag: 'v1', new_classes: ['Room'] }] }, 'new_classes'],
  [
    {
      durable_objects: { bindings: [{ name: 'ROOM', class_name: 'Unknown' }] },
    },
    'local SQLite',
  ],
  [
    {
      durable_objects: {
        bindings: [{ name: 'ROOM', class_name: 'Room', script_name: 'other' }],
      },
    },
    'script_name',
  ],
  [
    {
      ratelimits: [
        {
          name: 'RATE',
          namespace_id: '1',
          simple: { limit: 7, period: 60 },
          paid: true,
        },
      ],
    },
    'binding.paid',
  ],
])('rejects a Wrangler config fixture with %j', (change, expected) => {
  write(configPath, { ...freeWorker, ...change });
  expect(checkZeroCost(root)).toEqual([expect.stringContaining(expected)]);
});

test.each([
  [
    'apps/web/package.json',
    { dependencies: { 'livekit-client': '1.0.0' } },
    'livekit-client',
  ],
  [
    'package.json',
    { devDependencies: { vendor: 'npm:@upstash/redis@1.0.0' } },
    '@upstash/',
  ],
  ['workers/signaling/src/index.ts', 'import "mediasoup"', 'mediasoup'],
  [
    'packages/network/package.json',
    { dependencies: { 'node-turn': '1.0.0' } },
    'node-turn',
  ],
  [
    'packages/network/src/index.ts',
    'export const relay = "turn:relay.invalid";',
    'TURN URL',
  ],
  [
    'apps/web/src/App.svelte',
    '<script>const relay = "turns:relay.invalid";</script>',
    'TURN URL',
  ],
  [
    'packages/network/src/index.ts',
    String.raw`export const relay = "tu\u0072n:relay.invalid";`,
    'TURN URL',
  ],
  [
    'pnpm-lock.yaml',
    'packages:\n  stripe@1.0.0: {}\n',
    'forbidden transitive package family stripe',
  ],
])('rejects prohibited service fixture %s', (file, content, expected) => {
  write(file, content);
  expect(checkZeroCost(root)).toEqual([expect.stringContaining(expected)]);
});

test('allows SQLite Durable Objects, static assets, and valid rate-limit bindings', () => {
  write(
    configPath,
    '// Wrangler JSONC\n' +
      JSON.stringify({
        ...freeWorker,
        assets: {
          directory: 'dist',
          binding: 'ASSETS',
          run_worker_first: false,
        },
        ratelimits: [
          { name: 'RATE', namespace_id: '1', simple: { limit: 7, period: 60 } },
        ],
        vars: { ACCOUNT_SHARE: '0.5', ALLOWED_ORIGINS: '', RELAY: 'on' },
        observability: { enabled: false },
      }),
  );
  write(
    'apps/web/wrangler.toml',
    '[assets]\ndirectory = "dist"\nrun_worker_first = false\n',
  );
  write(
    'packages/network/src/index.ts',
    'const servers = ["stun:stun.invalid"]; const state = { turn: 1 };',
  );
  write('experiments/isolated/wrangler.toml', 'usage_model = "unbound"');
  expect(checkZeroCost(root)).toEqual([]);
});

test('cron allowlisting requires the exact config path and schedule', () => {
  const schedule = '0 0 * * *';
  const config = { triggers: { crons: [schedule] } };
  const allowlist = new Map([[configPath, [schedule]]]);
  expect(() => validateWrangler(config, configPath, allowlist)).not.toThrow();
  expect(() => validateWrangler(config, 'wrangler.jsonc', allowlist)).toThrow(
    /Cron/,
  );
  expect(() =>
    validateWrangler(
      { triggers: { crons: ['* * * * *'] } },
      configPath,
      allowlist,
    ),
  ).toThrow(/Cron/);
});

test('the executable fails closed on malformed Wrangler TOML', () => {
  write('wrangler.toml', 'assets = [');
  const executable = fileURLToPath(
    new URL('./check-zero-cost', import.meta.url),
  );
  expect(() => execFileSync(executable, { cwd: root, stdio: 'pipe' })).toThrow(
    expect.objectContaining({ status: 1, stderr: expect.any(Buffer) }),
  );
});

test('rejects duplicate JSONC keys even when the last value is allowed', () => {
  write(
    configPath,
    '{"assets":{"run_worker_first":true,"run_worker_first":false}}',
  );
  expect(checkZeroCost(root)).toEqual([
    expect.stringContaining('Duplicate Wrangler'),
  ]);
});
