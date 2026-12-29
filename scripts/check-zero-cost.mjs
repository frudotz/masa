import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getNodeValue, parseTree } from 'jsonc-parser';
import { parse as parseToml } from 'smol-toml';
import { parse as parseYaml } from 'yaml';
import {
  files,
  productDirectories,
  read,
  sourceExtensions,
} from './product-files.mjs';

// Entries require a reviewed cost measurement. Keys are repo-relative config paths.
const approvedCron = new Map();
// Plain settings of the budget guard. Vars never hold secrets, and other names need a review.
const approvedVars = ['ACCOUNT_SHARE', 'ALLOWED_ORIGINS', 'RELAY'];
const blockedPackages = [
  '@100mslive/',
  '@agoraio/',
  '@aws-sdk/client-chime-sdk-meetings',
  '@azure/cosmos',
  '@cloudflare/realtime',
  '@daily-co/',
  '@livekit/',
  '@mux/',
  '@neondatabase/',
  '@planetscale/',
  '@pusher/',
  '@sentry/',
  '@supabase/',
  '@twilio/',
  '@upstash/',
  '@vonage/',
  'ably',
  'agora-rtc-sdk-ng',
  'daily-js',
  'firebase',
  'firebase-admin',
  'livekit-client',
  'livekit-server-sdk',
  'mediasoup',
  'mediasoup-client',
  'node-turn',
  'posthog-js',
  'posthog-node',
  'pusher',
  'pusher-js',
  'stripe',
  'twilio',
  'twilio-video',
  'vonage',
];

function record(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function allowKeys(value, keys, label) {
  if (!record(value)) throw new Error(`${label} must be an object`);
  for (const key of Object.keys(value)) {
    if (!keys.includes(key))
      throw new Error(`${label}.${key} is outside the free-plan allowlist`);
  }
}

function entries(value, label) {
  if (!Array.isArray(value)) throw new Error(`${label} must be an array`);
  return value;
}

function text(value) {
  return typeof value === 'string' && value.length > 0;
}

function validateSqlite(config) {
  const sqlite = new Set();
  const tags = new Set();
  for (const migration of entries(config.migrations ?? [], 'migrations')) {
    allowKeys(
      migration,
      ['tag', 'new_sqlite_classes', 'renamed_classes', 'deleted_classes'],
      'migration',
    );
    if (!text(migration.tag) || tags.has(migration.tag))
      throw new Error('Expected a unique migration tag');
    tags.add(migration.tag);
    for (const name of entries(
      migration.new_sqlite_classes ?? [],
      'new_sqlite_classes',
    )) {
      if (!text(name) || sqlite.has(name))
        throw new Error('Expected a new SQLite class name');
      sqlite.add(name);
    }
    for (const rename of entries(
      migration.renamed_classes ?? [],
      'renamed_classes',
    )) {
      allowKeys(rename, ['from', 'to'], 'renamed class');
      if (
        !sqlite.delete(rename.from) ||
        !text(rename.to) ||
        sqlite.has(rename.to)
      ) {
        throw new Error('Only known SQLite classes can be renamed');
      }
      sqlite.add(rename.to);
    }
    for (const name of entries(
      migration.deleted_classes ?? [],
      'deleted_classes',
    )) {
      if (!sqlite.delete(name))
        throw new Error('Only known SQLite classes can be deleted');
    }
  }
  if (!Object.hasOwn(config, 'durable_objects')) return;
  allowKeys(config.durable_objects, ['bindings'], 'durable_objects');
  for (const binding of entries(
    config.durable_objects.bindings,
    'durable_objects.bindings',
  )) {
    allowKeys(binding, ['name', 'class_name'], 'durable object binding');
    if (!text(binding.name) || !sqlite.has(binding.class_name)) {
      throw new Error(
        'Durable Object bindings require a local SQLite class migration',
      );
    }
  }
}

export function validateWrangler(config, file, cronAllowlist = approvedCron) {
  allowKeys(
    config,
    [
      'name',
      'main',
      'compatibility_date',
      'compatibility_flags',
      'workers_dev',
      'preview_urls',
      'assets',
      'durable_objects',
      'migrations',
      'ratelimits',
      'triggers',
      'vars',
      'observability',
      '$schema',
    ],
    'wrangler',
  );
  if (Object.hasOwn(config, 'assets')) {
    const assets = config.assets;
    allowKeys(
      assets,
      [
        'directory',
        'binding',
        'html_handling',
        'not_found_handling',
        'run_worker_first',
      ],
      'assets',
    );
    if (
      Object.hasOwn(assets, 'run_worker_first') &&
      assets.run_worker_first !== false
    ) {
      throw new Error(
        'assets.run_worker_first must be false so static assets bypass the Worker',
      );
    }
  }
  if (Object.hasOwn(config, 'triggers')) {
    allowKeys(config.triggers, ['crons'], 'triggers');
    for (const cron of entries(config.triggers.crons, 'triggers.crons')) {
      if (!cronAllowlist.get(file)?.includes(cron))
        throw new Error('Cron is outside the allowlist');
    }
  }
  if (Object.hasOwn(config, 'vars')) {
    allowKeys(config.vars, approvedVars, 'vars');
    if (Object.values(config.vars).some((value) => typeof value !== 'string'))
      throw new Error('vars must be strings');
    if (
      Object.hasOwn(config.vars, 'ACCOUNT_SHARE') &&
      (!/^(?:0\.\d+|1)$/.test(config.vars.ACCOUNT_SHARE) ||
        Number(config.vars.ACCOUNT_SHARE) === 0)
    )
      throw new Error('vars.ACCOUNT_SHARE must be above 0 and at most 1');
  }
  if (Object.hasOwn(config, 'observability')) {
    allowKeys(config.observability, ['enabled'], 'observability');
    if (config.observability.enabled !== false)
      throw new Error('observability must be off');
  }
  for (const binding of entries(config.ratelimits ?? [], 'ratelimits')) {
    allowKeys(
      binding,
      ['name', 'namespace_id', 'simple'],
      'rate limit binding',
    );
    allowKeys(binding.simple, ['limit', 'period'], 'rate limit simple');
    if (
      !text(binding.name) ||
      typeof binding.namespace_id !== 'string' ||
      !/^[1-9]\d*$/.test(binding.namespace_id) ||
      !Number.isSafeInteger(binding.simple.limit) ||
      binding.simple.limit < 1 ||
      ![10, 60].includes(binding.simple.period)
    )
      throw new Error('Invalid rate limit binding');
  }
  validateSqlite(config);
}

function parseWrangler(source, file) {
  if (file.endsWith('.toml')) return parseToml(source);
  const errors = [];
  const tree = parseTree(source, errors, {
    disallowComments: file.endsWith('.json'),
    allowTrailingComma: file.endsWith('.jsonc'),
  });
  if (!tree || errors.length) throw new Error('Invalid Wrangler JSON or JSONC');
  function rejectDuplicateKeys(node) {
    if (node.type === 'object') {
      const keys = new Set();
      for (const property of node.children ?? []) {
        const key = property.children[0].value;
        if (keys.has(key))
          throw new Error('Duplicate Wrangler configuration key');
        keys.add(key);
      }
    }
    for (const child of node.children ?? []) rejectDuplicateKeys(child);
  }
  rejectDuplicateKeys(tree);
  return getNodeValue(tree);
}

function forbiddenPackage(specifier) {
  return blockedPackages.find((name) =>
    name.endsWith('/')
      ? specifier.startsWith(name)
      : specifier === name ||
        specifier.startsWith(`${name}/`) ||
        specifier.startsWith(`${name}@`),
  );
}

function decodeEscapes(source) {
  return source.replace(
    /\\(?:x([\da-f]{2})|u([\da-f]{4})|u\{([\da-f]{1,6})\})/gi,
    (escape, hex, unicode, extended) => {
      const point = Number.parseInt(hex ?? unicode ?? extended, 16);
      return point <= 0x10ffff ? String.fromCodePoint(point) : escape;
    },
  );
}

function sourceViolations(source) {
  const violations = new Set();
  const decoded = decodeEscapes(source);
  if (/(?:^|[\s"'=`(])turns?:[^\s"'`<>{},;]+/i.test(decoded)) {
    violations.add('TURN URL in product code');
  }
  for (const match of decoded.matchAll(
    /["'`]((?:npm:)?@?[a-z0-9][a-z0-9_./@-]*)["'`]/gi,
  )) {
    const name = forbiddenPackage(match[1].replace(/^npm:/, ''));
    if (name) violations.add(`forbidden third-party package family ${name}`);
  }
  return violations;
}

export function checkZeroCost(root) {
  const violations = [];
  for (const file of files(root, [
    'wrangler*.{toml,json,jsonc}',
    `${productDirectories}/**/wrangler*.{toml,json,jsonc}`,
  ])) {
    try {
      validateWrangler(parseWrangler(read(root, file), file), file);
    } catch (error) {
      // Parser diagnostics may contain config contents.
      const message =
        error instanceof SyntaxError || error.name === 'TomlError'
          ? 'Invalid Wrangler configuration'
          : error.message;
      violations.push(`${file}: ${message}`);
    }
  }
  for (const file of files(root, [
    'package.json',
    `${productDirectories}/**/package.json`,
  ])) {
    const manifest = JSON.parse(read(root, file));
    for (const field of [
      'dependencies',
      'devDependencies',
      'optionalDependencies',
      'peerDependencies',
    ]) {
      for (const [specifier, version] of Object.entries(
        manifest[field] ?? {},
      )) {
        const name =
          forbiddenPackage(specifier) ||
          (version.startsWith('npm:') && forbiddenPackage(version.slice(4)));
        if (name)
          violations.push(
            `${file}: forbidden third-party package family ${name}`,
          );
      }
    }
  }
  for (const file of files(root, 'pnpm-lock.yaml')) {
    const { packages = {} } = parseYaml(read(root, file));
    for (const specifier of Object.keys(packages)) {
      const name = forbiddenPackage(specifier);
      if (name)
        violations.push(`${file}: forbidden transitive package family ${name}`);
    }
  }
  for (const file of files(root, [
    `${productDirectories}/**/*.${sourceExtensions}`,
    `${productDirectories}/**/*.{json,jsonc,toml,yaml,yml,html,css,webmanifest}`,
  ])) {
    if (
      /(?:^|\/)(?:tests?|__tests__|e2e|fixtures|__fixtures__)(?:\/|$)|\.(?:test|spec)\.[^.]+$/.test(
        file,
      )
    )
      continue;
    for (const violation of sourceViolations(read(root, file)))
      violations.push(`${file}: ${violation}`);
  }
  return [...new Set(violations)];
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const violations = checkZeroCost(process.cwd());
  if (violations.length) {
    console.error(violations.join('\n'));
    process.exitCode = 1;
  } else {
    console.log('Zero-cost repository policy passed.');
  }
}
