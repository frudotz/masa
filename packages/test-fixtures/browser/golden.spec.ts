import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { build } from 'vite';
import expected from '../src/golden.json' with { type: 'json' };

test('protocol bytes and signatures match in this engine', async ({ page }) => {
  const result = await build({
    configFile: false,
    logLevel: 'error',
    build: {
      write: false,
      minify: true,
      lib: {
        entry: fileURLToPath(new URL('../src/golden.ts', import.meta.url)),
        formats: ['iife'],
        name: 'Golden',
      },
    },
  });
  const [bundle] = Array.isArray(result) ? result : [result];
  if (!bundle || !('output' in bundle)) throw new Error('Expected one bundle');
  // WebCrypto needs a secure context. The empty page never leaves this process.
  await page.route('**/*', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }),
  );
  await page.goto('http://localhost/golden');
  await page.addScriptTag({ content: bundle.output[0].code });
  const actual = await page.evaluate(async () => {
    const golden = (
      window as unknown as { Golden: typeof import('../src/golden') }
    ).Golden;
    return {
      vectors: await golden.goldenVectors(crypto.subtle),
      signature: await golden.signatureRoundTrip(crypto.subtle),
    };
  });
  expect(actual).toEqual({ vectors: expected, signature: true });
});
