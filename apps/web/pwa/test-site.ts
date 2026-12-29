import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { startLab } from '../../../workers/signaling/test/lab';

export type Base = '/' | '/masa/';
type Variant = 'A' | 'B' | 'broken' | 'kill' | 'quota';

interface Release {
  base: Base;
  variant: Variant;
  directory: string;
  chessChunk: string;
  shell: string[];
  all: string[];
  optional: string[];
  version: string;
}

const web = fileURLToPath(new URL('../', import.meta.url));
const mime: Record<string, string> = {
  '.css': 'text/css',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};

export async function startSite() {
  const output = await mkdtemp(join(tmpdir(), 'masa-pwa-'));
  const published = new Map<Base, Release>();
  const releases = new Map<string, Release>();
  const requests: string[] = [];
  const missing = new Set<string>();
  /** Taken, but never answered. */
  const stalled = new Set<string>();
  let offline = false;
  const server = createServer((request, response) => {
    const address = request.url ?? '/';
    requests.push(address);
    if (offline) {
      response.destroy();
      return;
    }
    const pathname = new URL(address, 'http://localhost').pathname;
    if (stalled.has(pathname)) return;
    const base = pathname.startsWith('/masa/') ? '/masa/' : '/';
    const release = published.get(base);
    const relative = pathname.slice(base.length);
    const file = extname(relative)
      ? relative
      : relative
        ? '404.html'
        : 'index.html';
    response.setHeader('Cache-Control', 'no-store');
    if (!release || missing.has(pathname)) {
      response.writeHead(404).end();
      return;
    }
    void readFile(join(release.directory, file)).then(
      (body) => {
        response.setHeader('Content-Type', mime[extname(file)] ?? 'text/plain');
        // Model the GitHub Pages error document for a deep link.
        response.writeHead(file === '404.html' ? 404 : 200).end(body);
      },
      () => response.writeHead(404).end(),
    );
  });

  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve()),
  );
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const lab = await startLab({ vars: { ALLOWED_ORIGINS: origin } });
  const service = (await lab.mf.ready).origin;

  async function release(base: Base, variant: Variant): Promise<Release> {
    const key = `${base}:${variant}`;
    const cached = releases.get(key);
    if (cached) return cached;
    const directory = join(output, base === '/' ? 'root' : 'sub', variant);
    process.env['VITE_BASE'] = base;
    process.env['VITE_ROOM_SERVICE'] = service;
    process.env['VITE_PWA_KILL'] = variant === 'kill' ? '1' : '0';
    try {
      await build({
        root: web,
        configFile: join(web, 'vite.config.ts'),
        logLevel: 'silent',
        build: { outDir: directory, emptyOutDir: true },
        // The bots' worker is a bundle of its own and does not see the plugin below.
        worker: {
          plugins: () => [
            { name: 'pwa-worker-fixture', augmentChunkHash: () => variant },
          ],
        },
        plugins: [
          {
            name: 'pwa-release-fixture',
            // A clean deploy replaces even game chunks never opened in the old tab.
            augmentChunkHash: () => variant,
            transformIndexHtml: () => [
              {
                tag: 'meta',
                attrs: { name: 'test-release', content: variant },
              },
            ],
            transform(source, id) {
              if (variant !== 'broken' || id !== join(web, 'src/main.ts'))
                return;
              const start =
                'mount(isFramedByOthers() ? Framed : App, { target });';
              if (!source.includes(start))
                throw new Error('main.ts no longer starts the app this way');
              return source.replace(
                start,
                'throw new Error("PWA test startup failure");',
              );
            },
          },
        ],
      });
    } finally {
      delete process.env['VITE_BASE'];
      delete process.env['VITE_ROOM_SERVICE'];
      delete process.env['VITE_PWA_KILL'];
    }
    const workerPath = join(directory, 'sw.js');
    const worker = await readFile(workerPath, 'utf8');
    const config = JSON.parse(
      /^const config = (.*);$/m.exec(worker)![1]!,
    ) as Pick<Release, 'version' | 'all' | 'optional' | 'shell'>;
    if (variant === 'quota') {
      // The real worker sees a native storage exception on its fetch cache writes.
      await writeFile(
        workerPath,
        `Cache.prototype.put = async () => {
        throw new DOMException('Test storage quota', 'QuotaExceededError');
      };\n${worker}`,
      );
    }
    const manifest = JSON.parse(
      await readFile(join(directory, '.vite/manifest.json'), 'utf8'),
    ) as Record<string, { file: string }>;
    const chessChunk = manifest['src/games/chess/ui.ts']!.file;
    const built = { base, variant, directory, chessChunk, ...config };
    releases.set(key, built);
    return built;
  }

  return {
    origin,
    service,
    requests,
    missing,
    stalled,
    release,
    publish(built: Release) {
      published.set(built.base, built);
    },
    reset() {
      requests.length = 0;
      missing.clear();
      stalled.clear();
      published.clear();
      offline = false;
    },
    goOffline() {
      offline = true;
    },
    goOnline() {
      offline = false;
    },
    async stop() {
      server.closeAllConnections();
      server.close();
      await lab.stop();
      await rm(output, { recursive: true, force: true });
    },
  };
}
