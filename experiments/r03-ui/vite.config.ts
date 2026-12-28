import { copyFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

function normalizeBase(raw: string | undefined): string {
  if (!raw || raw === '/') return '/';
  const withLeading = raw.startsWith('/') ? raw : `/${raw}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

function r03StaticPwaPlugin(options: {
  base: string;
  routingMode: 'history' | 'hash';
  swVersion: string;
  outDir: string;
}): Plugin {
  const { base, routingMode, swVersion, outDir } = options;

  return {
    name: 'r03-static-pwa',
    apply: 'build',
    transformIndexHtml(html) {
      return html
        .replace('href="icons/icon.svg"', `href="${base}icons/icon.svg"`)
        .replace('href="manifest.webmanifest"', `href="${base}manifest.webmanifest"`);
    },
    generateBundle(_outputOptions, bundle) {
      const shellAssets = new Set<string>([
        base,
        `${base}index.html`,
        `${base}manifest.webmanifest`,
        `${base}icons/icon.svg`,
        `${base}icons/icon-maskable.svg`
      ]);

      for (const [fileName, item] of Object.entries(bundle)) {
        if (item.type === 'chunk' && item.isEntry) {
          shellAssets.add(`${base}${fileName}`);
          for (const imported of item.imports) {
            shellAssets.add(`${base}${imported}`);
          }
          const viteMeta = (item as { viteMetadata?: { importedCss?: Set<string> } }).viteMetadata;
          if (viteMeta?.importedCss) {
            for (const cssFile of viteMeta.importedCss) {
              shellAssets.add(`${base}${cssFile}`);
            }
          }
        }
      }

      const manifest = {
        name: 'party-platform',
        short_name: 'party-platform',
        start_url: routingMode === 'hash' ? `${base}#/` : base,
        scope: base,
        display: 'standalone',
        background_color: '#141517',
        theme_color: '#141517',
        icons: [
          {
            src: `${base}icons/icon.svg`,
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any'
          },
          {
            src: `${base}icons/icon-maskable.svg`,
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'maskable'
          }
        ]
      };

      this.emitFile({
        type: 'asset',
        fileName: 'manifest.webmanifest',
        source: JSON.stringify(manifest, null, 2)
      });

      const precacheList = JSON.stringify(Array.from(shellAssets), null, 2);
      const swSource = `// R-03 Static Shell Service Worker (${swVersion})
const SW_VERSION = ${JSON.stringify(swVersion)};
const CACHE_NAME = 'party-platform-shell-' + SW_VERSION;
const BASE_PATH = ${JSON.stringify(base)};
const SHELL_URL = BASE_PATH + 'index.html';
const PRECACHE_URLS = ${precacheList};

function isApiPath(pathname) {
  return (
    pathname.startsWith('/v1/') ||
    pathname.startsWith('/api/') ||
    pathname === '/health' ||
    pathname.startsWith(BASE_PATH + 'v1/') ||
    pathname.startsWith(BASE_PATH + 'api/') ||
    pathname === BASE_PATH + 'health'
  );
}

self.addEventListener('install', (event) => {
  // Static shell cache only. Never call skipWaiting() automatically so active games are not reloaded.
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('party-platform-shell-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never cache API paths or dynamic signaling endpoints.
  if (isApiPath(url.pathname)) {
    return;
  }

  // Navigation requests: network-first, fall back to cached static shell when offline.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() =>
        caches.open(CACHE_NAME).then((cache) => cache.match(SHELL_URL))
      )
    );
    return;
  }

  // Static shell assets only: serve from shell cache if precached; otherwise network only.
  if (PRECACHE_URLS.includes(url.pathname)) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match(url.pathname).then((cached) => cached || fetch(request))
      )
    );
  }
});
`;

      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: swSource
      });
    },
    async closeBundle() {
      if (routingMode === 'history') {
        const dir = resolve(outDir);
        await copyFile(join(dir, 'index.html'), join(dir, '404.html'));
      }
    }
  };
}

export default defineConfig(() => {
  const base = normalizeBase(process.env.VITE_BASE_PATH);
  const routingMode = process.env.VITE_ROUTING_MODE === 'hash' ? 'hash' : 'history';
  const outDir = process.env.VITE_OUT_DIR || 'dist/root-history';
  const swVersion = process.env.VITE_SW_VERSION || 'r03-v1';

  return {
    base,
    plugins: [svelte(), r03StaticPwaPlugin({ base, routingMode, swVersion, outDir })],
    build: {
      outDir,
      emptyOutDir: true,
      target: 'es2022',
      sourcemap: false,
      modulePreload: {
        polyfill: false
      }
    }
  };
});
