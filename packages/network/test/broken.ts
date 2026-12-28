import { readFileSync, rmSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import type { Product } from './table';
import type { Rule } from './rules';

const here = fileURLToPath(new URL('.', import.meta.url));

/** The product with some lines replaced. Each `find` must occur exactly once. */
export async function brokenBuild(
  mutations: Rule['broken'][number],
): Promise<Product> {
  const left = new Set(mutations);
  const result = await build({
    stdin: {
      contents: "export * from '../src/index'; export * from '@masa/lobby';",
      resolveDir: here,
      loader: 'ts',
    },
    bundle: true,
    format: 'esm',
    write: false,
    plugins: [
      {
        name: 'mutate',
        setup({ onLoad }) {
          onLoad({ filter: /(network|lobby)\/src\/\w+\.ts$/ }, ({ path }) => {
            let contents = readFileSync(path, 'utf8');
            for (const mutation of mutations) {
              if (!path.endsWith('/' + mutation.file)) continue;
              if (contents.split(mutation.find).length !== 2)
                throw new Error(`Mutation does not fit ${mutation.file}`);
              contents = contents.replace(mutation.find, mutation.replace);
              left.delete(mutation);
            }
            return { contents, loader: 'ts' };
          });
        },
      },
    ],
  });
  if (left.size > 0) throw new Error('A mutation was not applied');
  const directory = mkdtempSync(join(tmpdir(), 'masa-broken-'));
  try {
    const file = join(directory, 'product.mjs');
    writeFileSync(file, result.outputFiles[0]!.text);
    return (await import(
      /* @vite-ignore */ pathToFileURL(file).href
    )) as Product;
  } finally {
    rmSync(directory, { recursive: true });
  }
}
