/* global self, caches, URL, fetch */
/* The build replaces this marker with only public, immutable asset paths. */
const config = __CONFIG__;
const cachePrefix = `masa-pwa-${encodeURIComponent(config.base)}-`;
const cacheName = `${cachePrefix}${config.version}`;
const url = (path) => new URL(config.base + path, self.location.origin).href;
const shellUrl = url('index.html');
const assets = new Set(config.all.map(url));

self.addEventListener('install', (event) => {
  if (config.kill) return;
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) => cache.addAll([shellUrl, ...config.shell.map(url)])),
  );
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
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
      if (config.kill) await self.registration.unregister();
      else await self.clients.claim();
    })(),
  );
});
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
    event.respondWith(
      fetch(request).catch(async () =>
        (await caches.open(cacheName)).match(shellUrl),
      ),
    );
    return;
  }
  if (address.search || !assets.has(address.href)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(cacheName);
      const cached = await cache.match(request, { ignoreVary: true });
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok && response.type === 'basic')
        await cache.put(request, response.clone());
      return response;
    })(),
  );
});
self.addEventListener('message', (event) => {
  if (event.data && Array.isArray(event.data.assets)) {
    const requested = event.data.assets.filter(
      (item) => typeof item === 'string' && assets.has(item),
    );
    event.waitUntil(
      caches.open(cacheName).then(async (cache) => {
        await Promise.allSettled(
          requested.map(async (item) => {
            if (!(await cache.match(item))) await cache.add(item);
          }),
        );
      }),
    );
    return;
  }
  if (event.data !== 'warm') return;
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) =>
        Promise.allSettled(config.optional.map((path) => cache.add(url(path)))),
      ),
  );
});

/* global __CONFIG__ */
