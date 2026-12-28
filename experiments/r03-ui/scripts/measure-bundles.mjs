import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

const DIST_ROOT = resolve(import.meta.dirname, '../dist');
const OUT_JSON = resolve(import.meta.dirname, '../tmp/bundle-report.json');

async function walkFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walkFiles(full)));
    } else if (entry.isFile()) {
      files.push(full);
    }
  }
  return files;
}

function measureBuffer(buf) {
  const gzip = gzipSync(buf, { level: 9 }).length;
  const brotli = brotliCompressSync(buf, {
    params: { [constants.BROTLI_PARAM_QUALITY]: 11 }
  }).length;
  return { raw: buf.length, gzip, brotli };
}

function toKiB(bytes) {
  return Number((bytes / 1024).toFixed(2));
}

async function analyzeBuild(name) {
  const dir = join(DIST_ROOT, name);
  const files = await walkFiles(dir);
  const items = [];

  for (const file of files) {
    const rel = relative(dir, file).replace(/\\/g, '/');
    const buf = await readFile(file);
    items.push({ file: rel, ...measureBuffer(buf) });
  }
  items.sort((a, b) => a.file.localeCompare(b.file));

  const sum = (list) =>
    list.reduce(
      (acc, cur) => ({
        raw: acc.raw + cur.raw,
        gzip: acc.gzip + cur.gzip,
        brotli: acc.brotli + cur.brotli
      }),
      { raw: 0, gzip: 0, brotli: 0 }
    );

  const initialJs = items.filter((i) => /^assets\/index-.*\.js$/.test(i.file));
  const initialCss = items.filter((i) => /^assets\/index-.*\.css$/.test(i.file));
  const shellOther = items.filter(
    (i) =>
      i.file === 'index.html' ||
      i.file === 'manifest.webmanifest' ||
      i.file.startsWith('icons/')
  );
  const swFile = items.filter((i) => i.file === 'sw.js');

  const lazyGameChunk = (prefix) => ({
    js: sum(items.filter((i) => i.file.startsWith(`assets/${prefix}-`) && i.file.endsWith('.js'))),
    css: sum(items.filter((i) => i.file.startsWith(`assets/${prefix}-`) && i.file.endsWith('.css'))),
    total: sum(items.filter((i) => i.file.startsWith(`assets/${prefix}-`)))
  });

  const initialJsTotal = sum(initialJs);
  const initialCssTotal = sum(initialCss);
  const criticalTotal = sum([...initialJs, ...initialCss, ...shellOther]);

  return {
    build: name,
    files: items,
    summary: {
      initialJs: initialJsTotal,
      initialCss: initialCssTotal,
      criticalAssetsTotal: criticalTotal,
      sw: sum(swFile),
      chunks: {
        checkers: lazyGameChunk('checkers'),
        fleet: lazyGameChunk('fleet'),
        raceBoard: lazyGameChunk('race-board')
      }
    }
  };
}

const builds = ['root-history', 'subpath-history', 'root-hash', 'subpath-hash', 'baseline'];
const report = {};

for (const name of builds) {
  report[name] = await analyzeBuild(name);
}

await mkdir(resolve(import.meta.dirname, '../tmp'), { recursive: true });
await writeFile(OUT_JSON, JSON.stringify(report, null, 2));

const main = report['root-history'].summary;
const base = report['baseline'].summary;

console.log('\n=== R-03 Bundle Measurement (root-history vs baseline) ===');
console.log(
  `| Asset / Chunk | Raw (KiB) | Gzip-9 (KiB) | Brotli-11 (KiB) | Budget (Gzip) | Status |`
);
console.log(`|---|---:|---:|---:|---:|---|`);

const rows = [
  ['Initial Route JS (Svelte 5 SPA)', main.initialJs, 180],
  ['Initial Route CSS (Svelte 5 SPA)', main.initialCss, null],
  ['Catalogue + Critical Shell Assets', main.criticalAssetsTotal, 350],
  ['Service Worker (sw.js)', main.sw, null],
  ['Lazy Chunk: checkers (JS)', main.chunks.checkers.js, 150],
  ['Lazy Chunk: checkers (CSS)', main.chunks.checkers.css, null],
  ['Lazy Chunk: checkers (JS+CSS)', main.chunks.checkers.total, 150],
  ['Lazy Chunk: fleet (JS)', main.chunks.fleet.js, 150],
  ['Lazy Chunk: fleet (CSS)', main.chunks.fleet.css, null],
  ['Lazy Chunk: fleet (JS+CSS)', main.chunks.fleet.total, 150],
  ['Lazy Chunk: race-board (JS+CSS)', main.chunks.raceBoard.total, 150],
  ['Vanilla Baseline (JS)', base.initialJs, null],
  ['Vanilla Baseline (CSS)', base.initialCss, null],
  ['Vanilla Baseline (Total Shell)', base.criticalAssetsTotal, null]
];

for (const [label, metric, budget] of rows) {
  const gzipKiB = toKiB(metric.gzip);
  const status = budget === null ? 'INFO' : gzipKiB <= budget ? 'PASS' : 'FAIL';
  const budgetStr = budget === null ? '—' : `<= ${budget} KiB`;
  console.log(
    `| ${label} | ${toKiB(metric.raw)} | ${gzipKiB} | ${toKiB(metric.brotli)} | ${budgetStr} | ${status} |`
  );
}

const svelteRuntimeDeltaGzip = toKiB(main.initialJs.gzip - base.initialJs.gzip);
const svelteRuntimeDeltaBrotli = toKiB(main.initialJs.brotli - base.initialJs.brotli);
console.log(
  `\nDelta (Full 4-screen Svelte SPA initial JS vs Vanilla single-board JS): +${svelteRuntimeDeltaGzip} KiB gzip / +${svelteRuntimeDeltaBrotli} KiB brotli`
);
