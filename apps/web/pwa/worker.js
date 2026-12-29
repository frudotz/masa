/* global self, caches, URL, fetch, setTimeout, __CONFIG__ */
/* The build replaces this marker with public static asset paths. */
const config = __CONFIG__;
const cachePrefix = `masa-pwa-${encodeURIComponent(config.base)}-`;
const cacheName = `${cachePrefix}${config.version}`;
const url = (path) => new URL(config.base + path, self.location.origin).href;
const shellUrl = url('index.html');
const assets = new Set(config.all.map(url));
let warming;
/** A weak connection can keep a request open for minutes. */
const PATIENCE_MS = 5000;

self.addEventListener('install', (event) => {
  if (config.kill) {
    event.waitUntil(self.skipWaiting());
    return;
  }
  // addAll is atomic. A missing file or a failed write rejects installation.
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) => cache.addAll([shellUrl, ...config.shell.map(url)])),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const names = await caches.keys();
        await Promise.all(
          names
            .filter(
              (name) =>
                name.startsWith(cachePrefix) &&
                (config.kill || name !== cacheName),
            )
            .map((name) => caches.delete(name)),
        );
      } finally {
        if (config.kill) await self.registration.unregister();
        else await self.clients.claim();
      }
    })(),
  );
});

/** The page from the network. If that fails or says nothing for too long, the stored one. */
async function openPage(request) {
  const online = fetch(request, { cache: 'no-cache' });
  const late = new Promise((resolve) => setTimeout(resolve, PATIENCE_MS));
  const answer = await Promise.race([online, late]).catch(() => undefined);
  if (answer) return answer;
  // Without a stored page there is nothing but to go on waiting.
  const cached = await caches
    .match(shellUrl, { cacheName })
    .catch(() => undefined);
  return cached ?? online;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const address = new URL(request.url);
  if (
    config.kill ||
    request.method !== 'GET' ||
    address.origin !== self.location.origin
  )
    return;

  if (request.mode === 'navigate' && address.pathname.startsWith(config.base)) {
    // Never persist a visited URL. Only the installed, versioned shell is used offline.
    event.respondWith(openPage(request));
    return;
  }
  if (!assets.has(address.href)) return;

  event.respondWith(
    (async () => {
      const cached = await caches
        .match(address.href, { cacheName, ignoreVary: true })
        .catch(() => undefined);
      if (cached) return cached;

      const response = await fetch(request);
      if (response.ok && response.type === 'basic') {
        try {
          const cache = await caches.open(cacheName);
          await cache.put(address.href, response.clone());
        } catch {
          // A quota or storage failure must not discard a valid network response.
        }
      }
      return response;
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (config.kill || event.data !== 'warm') return;
  warming ??= caches
    .open(cacheName)
    .then((cache) =>
      Promise.allSettled(
        config.optional.map(async (path) => {
          const asset = url(path);
          if (!(await cache.match(asset, { ignoreVary: true }))) {
            await cache.add(asset);
          }
        }),
      ),
    )
    .catch(() => undefined)
    .finally(() => {
      warming = undefined;
    });
  event.waitUntil(warming);
});
