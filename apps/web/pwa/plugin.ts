import { createHash } from 'node:crypto';
import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import type { Plugin, ResolvedConfig } from 'vite';

interface Entry {
  file: string;
  imports?: string[];
  css?: string[];
  assets?: string[];
}

/** Uncompressed. What every visitor without data saving downloads in the background. */
const optionalLimit = 1024 * 1024;

export function pwa(): Plugin {
  let config: ResolvedConfig;
  let bootstrap: string;
  let bootstrapName: string;
  return {
    name: 'masa:pwa',
    apply: 'build',
    configResolved(value) {
      config = value;
      bootstrap = readFileSync(join(config.root, 'pwa', 'register.js'), 'utf8');
      const hash = createHash('sha256')
        .update(bootstrap)
        .digest('hex')
        .slice(0, 16);
      bootstrapName = `pwa-start-${hash}.js`;
    },
    transformIndexHtml() {
      // After the meta tags of the page: before them, requests would still name its address.
      const injectTo = 'head' as const;
      return [
        {
          tag: 'script',
          injectTo,
          attrs: { defer: true, src: `${config.base}${bootstrapName}` },
        },
        {
          tag: 'meta',
          injectTo,
          attrs: { name: 'theme-color', content: '#a9cdc4' },
        },
        {
          tag: 'link',
          injectTo,
          attrs: {
            rel: 'icon',
            type: 'image/svg+xml',
            href: `${config.base}icon.svg`,
          },
        },
        {
          tag: 'link',
          injectTo,
          attrs: {
            rel: 'manifest',
            href: `${config.base}manifest.webmanifest`,
          },
        },
      ];
    },
    closeBundle() {
      const out = config.build.outDir;
      const base = config.base;
      const manifest = JSON.parse(
        readFileSync(join(out, '.vite/manifest.json'), 'utf8'),
      ) as Record<string, Entry>;
      const paths = (entry: Entry): string[] => [
        entry.file,
        ...(entry.css ?? []),
        ...(entry.assets ?? []),
      ];
      const visited = new Set<string>();
      function visit(key: string): void {
        if (visited.has(key)) return;
        visited.add(key);
        for (const dependency of manifest[key]?.imports ?? [])
          visit(dependency);
      }
      visit('index.html');
      const shell = [
        bootstrapName,
        ...new Set([...visited].flatMap((key) => paths(manifest[key]!))),
      ];
      const all = [
        ...new Set([...shell, ...Object.values(manifest).flatMap(paths)]),
      ];
      const optional = all.filter((path) => !shell.includes(path));
      const optionalBytes = optional.reduce(
        (sum, path) => sum + statSync(join(out, path)).size,
        0,
      );
      if (optionalBytes > optionalLimit)
        throw new Error(
          `Offline games take ${optionalBytes} B, more than ${optionalLimit} B. Decide what is saved on a first visit.`,
        );
      const html = readFileSync(join(out, 'index.html'));
      copyFileSync(join(out, 'index.html'), join(out, '404.html'));
      for (const name of [
        'icon.svg',
        'icon-192.png',
        'icon-512.png',
        'icon-maskable-512.png',
      ]) {
        mkdirSync(dirname(join(out, name)), { recursive: true });
        copyFileSync(join(config.root, 'pwa', name), join(out, name));
      }
      const webmanifest = {
        name: 'Masa',
        short_name: 'Masa',
        lang: 'tr',
        start_url: base,
        scope: base,
        display: 'standalone',
        background_color: '#a9cdc4',
        theme_color: '#a9cdc4',
        icons: [
          { src: `${base}icon-192.png`, sizes: '192x192', type: 'image/png' },
          { src: `${base}icon-512.png`, sizes: '512x512', type: 'image/png' },
          {
            src: `${base}icon-maskable-512.png`,
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      };
      writeFileSync(
        join(out, 'manifest.webmanifest'),
        JSON.stringify(webmanifest),
      );
      writeFileSync(join(out, bootstrapName), bootstrap);
      const template = readFileSync(
        join(config.root, 'pwa', 'worker.js'),
        'utf8',
      );
      const release = {
        base,
        shell,
        all,
        optional,
        kill: process.env.VITE_PWA_KILL === '1',
      };
      const version = createHash('sha256')
        .update(html)
        .update(template)
        .update(JSON.stringify(release))
        .digest('hex')
        .slice(0, 16);
      const worker = template.replace(
        'const config = __CONFIG__;',
        `const config = ${JSON.stringify({ ...release, version })};`,
      );
      writeFileSync(join(out, 'sw.js'), worker);
      // Build notes that no visitor needs.
      writeFileSync(join(out, '.assetsignore'), '.vite\n');
      writeFileSync(
        join(out, '_headers'),
        `/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  X-Frame-Options: DENY\n\n${base}sw.js\n  Cache-Control: no-cache\n`,
      );
    },
  };
}
