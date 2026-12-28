import { realpathSync, statSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'svelte/compiler';
import ts from 'typescript';
import {
  files,
  productDirectories,
  read,
  sourceExtensions,
} from './product-files.mjs';

const core = new Map([
  ['packages/game-sdk', new Set()],
  ['packages/game-engine', new Set(['@masa/game-sdk'])],
]);
const testModules = new Set(['vitest', 'fast-check']);
const testPath = /(?:^|\/)(?:tests?|__tests__)(?:\/|$)|\.(?:test|spec)(?:\.|$)/;
const forbiddenGlobals = new Set([
  'Date',
  'globalThis',
  'global',
  'window',
  'document',
  'navigator',
  'location',
  'performance',
  'crypto',
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'EventSource',
  'RTCPeerConnection',
  'WebTransport',
  'Worker',
  'SharedWorker',
  'self',
  'setTimeout',
  'setInterval',
  'queueMicrotask',
  'requestAnimationFrame',
  'eval',
  'Function',
  'require',
  'module',
  'process',
]);
const dependencyFields = [
  'dependencies',
  'optionalDependencies',
  'peerDependencies',
  'devDependencies',
];

function workspacePackage(file) {
  return file.split('/').slice(0, 2).join('/');
}

function packageName(specifier) {
  return specifier
    .split('/')
    .slice(0, specifier.startsWith('@') ? 2 : 1)
    .join('/');
}

function isGame(directory) {
  return directory?.startsWith('games/');
}

function withinPackage(root, file, specifier) {
  const target = resolve(root, dirname(file), specifier);
  const owner = resolve(root, workspacePackage(file));
  const within = (path) => {
    const tail = relative(owner, path);
    return (
      tail !== '..' &&
      !tail.startsWith('../') &&
      !tail.startsWith('/') &&
      !tail
        .split('/')
        .some((segment) => ['dist', 'node_modules'].includes(segment))
    );
  };
  if (!within(target)) return false;
  // Resolve existing path components too, so a symlink cannot cross this boundary.
  let ancestor = target;
  while (!statSync(ancestor, { throwIfNoEntry: false }))
    ancestor = dirname(ancestor);
  return within(realpathSync(ancestor));
}

function siblingGame(root, file, specifier, directories) {
  if (specifier.startsWith('.') || specifier.startsWith('/')) {
    const target = relative(root, resolve(root, dirname(file), specifier));
    return (
      isGame(workspacePackage(target)) &&
      workspacePackage(target) !== workspacePackage(file)
    );
  }
  const target = directories.get(packageName(specifier));
  return isGame(target) && target !== workspacePackage(file);
}

function scripts(file, source) {
  if (!file.endsWith('.svelte')) return [{ source, offset: 0 }];
  const { instance, module } = parse(source, { filename: file, modern: true });
  return [instance, module].filter(Boolean).map(({ content }) => ({
    source: source.slice(content.start, content.end),
    offset: content.start,
  }));
}

function importTarget(node) {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node))
    return node.moduleSpecifier;
  if (
    ts.isImportEqualsDeclaration(node) &&
    ts.isExternalModuleReference(node.moduleReference)
  ) {
    return node.moduleReference.expression;
  }
  if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument))
    return node.argument.literal;
  if (
    ts.isCallExpression(node) &&
    (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
      (ts.isIdentifier(node.expression) && node.expression.text === 'require'))
  ) {
    return node.arguments[0] ?? node;
  }
}

export function checkBoundaries(root) {
  root = realpathSync(root);
  const violations = [];
  const manifests = files(root, `${productDirectories}/*/package.json`);
  const directories = new Map(
    manifests.map((file) => [
      JSON.parse(read(root, file)).name,
      workspacePackage(file),
    ]),
  );

  for (const file of manifests) {
    const directory = workspacePackage(file);
    const allowed = core.get(directory);
    if (!allowed && !isGame(directory)) continue;
    const manifest = JSON.parse(read(root, file));
    for (const field of dependencyFields) {
      for (const [name, version] of Object.entries(manifest[field] ?? {})) {
        const target = /^(?:npm|workspace):@?[a-z]/.test(version)
          ? packageName(
              version.slice(version.indexOf(':') + 1).split(/(?<=.)@/)[0],
            )
          : name;
        const linkedGame =
          /^(?:file|link|workspace):\.{1,2}\//.test(version) &&
          siblingGame(
            root,
            file,
            version.slice(version.indexOf(':') + 1),
            directories,
          );
        if (
          (allowed &&
            !(allowed.has(name) && version === 'workspace:*') &&
            !(
              field === 'devDependencies' &&
              testModules.has(name) &&
              /^\d+\.\d+\.\d+$/.test(version)
            )) ||
          (isGame(directory) &&
            (siblingGame(root, file, target, directories) || linkedGame))
        ) {
          violations.push(`${file}: forbidden dependency ${name}`);
        }
      }
    }
    if (manifest.imports)
      violations.push(`${file}: package import aliases are forbidden here`);
  }

  for (const file of files(
    root,
    `${productDirectories}/*/**/*.${sourceExtensions}`,
  )) {
    const directory = workspacePackage(file);
    const allowed = core.get(directory);
    if (!allowed && !isGame(directory)) continue;
    if (allowed && !/\.[cm]?tsx?$/.test(file)) {
      violations.push(`${file}: core packages use TypeScript only`);
      continue;
    }
    try {
      const source = read(root, file);
      for (const script of scripts(file, source)) {
        const tree = ts.createSourceFile(
          file.endsWith('.svelte') ? `${file}.ts` : file,
          script.source,
          ts.ScriptTarget.Latest,
          true,
        );
        const report = (node, message) => {
          const offset = script.offset + node.getStart(tree);
          violations.push(
            `${file}:${source.slice(0, offset).split('\n').length}: ${message}`,
          );
        };
        if (
          allowed &&
          (tree.libReferenceDirectives.length ||
            tree.typeReferenceDirectives.length ||
            tree.referencedFiles.length)
        ) {
          violations.push(
            `${file}: core packages cannot add ambient references`,
          );
        }
        const visit = (node) => {
          const target = importTarget(node);
          if (target) {
            if (!ts.isStringLiteralLike(target)) {
              report(target, 'module specifiers must be static strings');
            } else if (allowed) {
              const name = target.text;
              const testSource = testPath.test(file);
              const testImport = testSource && testModules.has(name);
              const localImport =
                name.startsWith('.') &&
                withinPackage(root, file, name) &&
                (testSource || !testPath.test(name));
              if (!allowed.has(name) && !testImport && !localImport) {
                report(target, 'forbidden core import');
              }
            } else if (
              siblingGame(root, file, target.text, directories) ||
              target.text.startsWith('#')
            ) {
              report(
                target,
                'games cannot import another game or use package import aliases',
              );
            }
          }
          if (allowed && ts.isIdentifier(node)) {
            const parent = node.parent;
            const memberName =
              ts.isPropertyAccessExpression(parent) && parent.name === node;
            if (!memberName && forbiddenGlobals.has(node.text))
              report(node, `forbidden core global ${node.text}`);
            if (!memberName && node.text === 'Math') {
              if (
                !ts.isPropertyAccessExpression(parent) ||
                parent.expression !== node ||
                parent.name.text === 'random'
              ) {
                report(
                  node,
                  'use only named, deterministic Math members in core code',
                );
              }
            }
          }
          if (isGame(directory) && ts.isMetaProperty(node)) {
            const parent = node.parent;
            if (
              ts.isElementAccessExpression(parent) ||
              (ts.isPropertyAccessExpression(parent) &&
                parent.name.text.startsWith('glob'))
            ) {
              report(node, 'game imports must be enumerated explicitly');
            }
          }
          ts.forEachChild(node, visit);
        };
        visit(tree);
      }
    } catch (error) {
      violations.push(`${file}: could not scan source (${error.name})`);
    }
  }
  return violations;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const violations = checkBoundaries(process.cwd());
  if (violations.length) {
    console.error(violations.join('\n'));
    process.exitCode = 1;
  } else {
    console.log('Dependency boundaries passed.');
  }
}
