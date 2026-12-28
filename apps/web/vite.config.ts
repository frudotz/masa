import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';
import { rulesText } from './rules-text';
import { pwa } from './pwa/plugin';
import {
  contentSecurityPolicy,
  roomService,
} from './src/lib/connection/service';

const web = fileURLToPath(new URL('.', import.meta.url));
const workspace = resolve(web, '../..');

const address = process.env.VITE_ROOM_SERVICE;
const service = roomService(address);
if (address && !service)
  throw new Error('VITE_ROOM_SERVICE must be an https origin, without a path');

export default defineConfig({
  base: process.env.VITE_BASE ?? '/',
  plugins: [
    svelte(),
    pwa(),
    rulesText(resolve(workspace, 'docs/rules/short')),
    {
      // The built page may talk to itself and to this one room service.
      name: 'masa:content-security-policy',
      apply: 'build',
      transformIndexHtml: () => [
        {
          tag: 'meta',
          attrs: {
            'http-equiv': 'Content-Security-Policy',
            content: `${contentSecurityPolicy(service)}; manifest-src 'self'; worker-src 'self'`,
          },
          injectTo: 'head-prepend',
        },
      ],
    },
    {
      name: 'masa:bundle-modules',
      apply: 'build',
      generateBundle(_options, bundle) {
        const chunks = Object.fromEntries(
          Object.values(bundle)
            .filter((output) => output.type === 'chunk')
            .map((chunk) => [
              chunk.fileName,
              Object.keys(chunk.modules)
                .map((id) => relative(workspace, id).replaceAll('\\', '/'))
                .filter(
                  (id) =>
                    id.startsWith('games/') ||
                    id.startsWith('apps/web/src/catalog/'),
                ),
            ]),
        );
        this.emitFile({
          type: 'asset',
          fileName: '.vite/budget-modules.json',
          source: JSON.stringify(chunks),
        });
      },
    },
  ],
  build: { manifest: true, assetsInlineLimit: 0 },
});
