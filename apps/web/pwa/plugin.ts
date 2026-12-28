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

export function pwa(): Plugin {
  let config: ResolvedConfig;
  return {
    name: 'masa:pwa',
    apply: 'build',
    configResolved(value) {
      config = value;
    },
    transformIndexHtml() {
      return [
        { tag: 'meta', attrs: { name: 'theme-color', content: '#a9cdc4' } },
        {
          tag: 'link',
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
        ...new Set([...visited].flatMap((key) => paths(manifest[key]!))),
      ];
      const all = [...new Set(Object.values(manifest).flatMap(paths))];
      const optional = all.filter((path) => !shell.includes(path));
      const optionalBytes = optional.reduce(
        (sum, path) => sum + statSync(join(out, path)).size,
        0,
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
      const version = createHash('sha256')
        .update(html)
        .update(JSON.stringify(all))
        .digest('hex')
        .slice(0, 16);
      const worker = readFileSync(
        join(config.root, 'pwa', 'worker.js'),
        'utf8',
      ).replace(
        '__CONFIG__',
        JSON.stringify({
          base,
          version,
          shell,
          all,
          optional: optionalBytes <= 250 * 1024 ? optional : [],
          kill: process.env.VITE_PWA_KILL === '1',
        }),
      );
      writeFileSync(join(out, 'sw.js'), worker);
      writeFileSync(
        join(out, '_headers'),
        '/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  X-Frame-Options: DENY\n\n/sw.js\n  Cache-Control: no-cache\n',
      );
    },
  };
}
