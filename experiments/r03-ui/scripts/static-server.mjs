import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

/**
 * Starts a static HTTP server emulating either:
 * - 'gh-pages': missing files return 404.html with HTTP status 404
 * - 'spa-fallback': missing files return index.html with HTTP status 200 (Cloudflare Pages behavior)
 * Also serves uncached dynamic mock API routes (/v1/*, /api/*, /health).
 */
export async function startStaticServer(options) {
  const {
    distDir,
    basePath = '/',
    mode = 'spa-fallback',
    port = 0
  } = options;

  const rootDir = resolve(distDir);
  const normalizedBase =
    basePath === '/'
      ? '/'
      : `/${basePath.replace(/^\/+|\/+$/g, '')}/`;

  let apiCounter = 0;
  let swVersionOverride = null;

  const server = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = reqUrl.pathname;

    // Dynamic API endpoints (never cached)
    if (
      pathname.startsWith('/v1/') ||
      pathname.startsWith('/api/') ||
      pathname === '/health' ||
      pathname.startsWith(`${normalizedBase}v1/`) ||
      pathname.startsWith(`${normalizedBase}api/`) ||
      pathname === `${normalizedBase}health`
    ) {
      apiCounter += 1;
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store'
      });
      res.end(
        JSON.stringify({
          ok: true,
          mockApi: true,
          path: pathname,
          seq: apiCounter
        })
      );
      return;
    }

    // Redirect /masa -> /masa/ when subpath is configured
    const baseNoSlash = normalizedBase.slice(0, -1);
    if (normalizedBase !== '/' && pathname === baseNoSlash) {
      res.writeHead(301, { Location: `${normalizedBase}${reqUrl.search}` });
      res.end();
      return;
    }

    if (normalizedBase !== '/' && !pathname.startsWith(normalizedBase)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found outside base path');
      return;
    }

    const relRaw =
      normalizedBase === '/'
        ? pathname.replace(/^\/+/, '')
        : pathname.slice(normalizedBase.length);
    const relPath = relRaw === '' ? 'index.html' : relRaw;

    const candidate = resolve(rootDir, normalize(relPath));
    if (!candidate.startsWith(rootDir)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    try {
      const info = await stat(candidate);
      if (info.isFile()) {
        let body = await readFile(candidate);
        const ext = extname(candidate);
        if (relPath === 'sw.js' && swVersionOverride) {
          body = Buffer.from(
            body.toString('utf8').replace(/const SW_VERSION = "[^"]+";/, `const SW_VERSION = ${JSON.stringify(swVersionOverride)};`)
          );
        }
        const headers = {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'Cache-Control': relPath === 'sw.js' ? 'no-cache' : 'public, max-age=3600'
        };
        res.writeHead(200, headers);
        res.end(body);
        return;
      }
    } catch {
      // File missing: fall through to server mode fallback
    }

    // Asset files that are genuinely missing should return plain 404 (not HTML)
    if (relPath.startsWith('assets/') || relPath.startsWith('icons/')) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Asset not found');
      return;
    }

    if (mode === 'gh-pages') {
      try {
        const notFoundHtml = await readFile(join(rootDir, '404.html'));
        res.writeHead(404, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-cache'
        });
        res.end(notFoundHtml);
      } catch {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('404 Not Found (no 404.html)');
      }
      return;
    }

    // SPA fallback (Cloudflare Pages)
    const indexHtml = await readFile(join(rootDir, 'index.html'));
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-cache'
    });
    res.end(indexHtml);
  });

  await new Promise((resolveListen) => {
    server.listen(port, '127.0.0.1', () => resolveListen(undefined));
  });

  const address = server.address();
  const actualPort = typeof address === 'object' && address ? address.port : port;
  const origin = `http://127.0.0.1:${actualPort}`;

  return {
    origin,
    baseUrl: `${origin}${normalizedBase}`,
    setSwVersion(version) {
      swVersionOverride = version;
    },
    getApiCounter() {
      return apiCounter;
    },
    async close() {
      await new Promise((resolveClose) => server.close(() => resolveClose(undefined)));
    }
  };
}
