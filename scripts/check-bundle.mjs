import { readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { gzipSync } from 'node:zlib';

const dist = 'apps/web/dist';
const manifest = JSON.parse(
  readFileSync(join(dist, '.vite/manifest.json'), 'utf8'),
);
const modules = JSON.parse(
  readFileSync(join(dist, '.vite/budget-modules.json'), 'utf8'),
);
const limits = { route: 180, catalog: 350, game: 150 };
const kiB = 1024;

function staticClosure(roots) {
  const pending = [...roots];
  const visited = new Set();
  while (pending.length) {
    const key = pending.pop();
    if (visited.has(key)) continue;
    visited.add(key);
    if (!manifest[key]) throw new Error(`Missing manifest entry: ${key}`);
    pending.push(...(manifest[key].imports ?? []));
  }
  return [...visited].map((key) => manifest[key]);
}

function assets(chunks) {
  return new Set(
    chunks.flatMap((entry) => [
      entry.file,
      ...(entry.css ?? []),
      ...(entry.assets ?? []),
    ]),
  );
}

function check(label, budget, paths) {
  const kinds = { font: 0, image: 0, other: 0 };
  for (const path of paths) {
    const content = readFileSync(join(dist, path));
    const extension = extname(path);
    const kind = /\.(?:woff2?|ttf|otf)$/.test(extension)
      ? 'font'
      : /\.(?:svg|png|jpe?g|webp|avif|gif|ico)$/.test(extension)
        ? 'image'
        : 'other';
    const gzip = gzipSync(content).length;
    kinds[kind] += kind === 'other' ? gzip : Math.min(gzip, content.length);
  }
  const total = Object.values(kinds).reduce((sum, value) => sum + value, 0);
  const detail = [...paths].some((path) => !path.endsWith('.js'))
    ? ` (fonts ${kinds.font} B, images ${kinds.image} B compressed)`
    : '';
  console.log(`${label}: ${total} B / ${budget} KiB${detail}`);
  if (total > budget * kiB) process.exitCode = 1;
}

const root = Object.keys(manifest).find(
  (key) => key === 'index.html' && manifest[key].isEntry,
);
if (!root) throw new Error('Missing first route in Vite manifest');
const route = staticClosure([root]);
check(
  'First-route JavaScript (gzip)',
  limits.route,
  [...assets(route)].filter((file) => /\.[cm]?js$/.test(file)),
);

const catalogRoots = Object.entries(manifest).filter(([, entry]) =>
  modules[entry.file]?.some((id) => id.startsWith('apps/web/src/catalog/')),
);
const critical = assets(
  staticClosure([root, ...catalogRoots.map(([key]) => key)]),
);
critical.add('index.html');
check('Catalog and critical assets', limits.catalog, critical);

const games = new Map();
for (const [key, entry] of Object.entries(manifest)) {
  const owners = new Set(
    (modules[entry.file] ?? [])
      .filter((id) => id.startsWith('games/'))
      .map((id) => id.split('/')[1]),
  );
  for (const owner of owners) {
    if (!games.has(owner)) games.set(owner, []);
    games.get(owner).push(key);
  }
}
for (const [game, keys] of games) {
  const bundled = assets(staticClosure(keys));
  if (keys.some((key) => critical.has(manifest[key].file))) {
    console.error(`${game}: game code is part of the static shell or catalog`);
    process.exitCode = 1;
  }
  check(
    `Game ${game} (gzip)`,
    limits.game,
    [...bundled].filter(
      (file) => /\.[cm]?js$/.test(file) && !critical.has(file),
    ),
  );
}
if (games.size === 0)
  console.log(
    `Game JavaScript (gzip): no game chunks emitted, per-game cap ${limits.game} KiB`,
  );
