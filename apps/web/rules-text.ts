import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

/** The short rules of one game in one language, from `docs/rules/short/<game>.<locale>.md`. */
export interface RulesText {
  /** One sentence: what wins. */
  readonly goal: string;
  readonly rules: readonly string[];
  /** What people often mix up, with the heading of the file. */
  readonly mixedTitle: string;
  readonly mixed: readonly string[];
}

/**
 * The format: `# Name`, one line with the goal, a list, `## Heading`, a second list. Plain text only.
 * Anything else stops the build, so that a changed file is never shown half.
 */
export function parseRules(source: string, file: string): RulesText {
  const fail = (line: string): never => {
    throw new Error(`${file}: unexpected line "${line.slice(0, 60)}"`);
  };
  let goal = '';
  let mixedTitle = '';
  let named = false;
  const rules: string[] = [];
  const mixed: string[] = [];
  for (const line of source.split(/\r?\n/).map((text) => text.trim())) {
    if (line === '') continue;
    if (/[<>`*_[\]]/.test(line)) fail(line);
    if (line.startsWith('# ') && !named) named = true;
    else if (line.startsWith('## ') && rules.length > 0 && !mixedTitle)
      mixedTitle = line.slice(3);
    else if (line.startsWith('- ') && goal)
      (mixedTitle ? mixed : rules).push(line.slice(2));
    else if (named && !goal && !/^[#-]/.test(line)) goal = line;
    else fail(line);
  }
  if (!goal || rules.length === 0 || mixed.length === 0)
    throw new Error(`${file}: goal, rules or the second list are missing`);
  return { goal, rules, mixedTitle, mixed };
}

const locales = ['tr', 'en'] as const;
// These rule texts are ready ahead of their game's web release.
const unpublished = new Set(['backgammon']);

/** Validate all texts and return only those for published games. */
export function readRules(
  folder: string,
  locale: (typeof locales)[number],
): Record<string, RulesText> | null {
  if (!existsSync(folder)) return null;
  const names = readdirSync(folder).filter((name) => name.endsWith('.md'));
  const games = new Set(
    names.map((name) => name.replace(/\.(tr|en)\.md$/, '')),
  );
  // A game that is there in one language only fails here, because the other file cannot be read.
  return Object.fromEntries(
    [...games].sort().flatMap((game) => {
      const file = `${game}.${locale}.md`;
      const rules = parseRules(readFileSync(join(folder, file), 'utf8'), file);
      return unpublished.has(game) ? [] : [[game, rules]];
    }),
  );
}

const prefix = 'virtual:masa-rules/';

/** Offers the texts as `virtual:masa-rules/tr` and `/en`, read at build time. */
export function rulesText(folder: string): Plugin {
  return {
    name: 'masa:rules-text',
    resolveId: (id) => (id.startsWith(prefix) ? `\0${id}` : undefined),
    load(id) {
      const locale = locales.find((name) => id === `\0${prefix}${name}`);
      if (!locale) return undefined;
      const texts = readRules(folder, locale);
      if (texts)
        for (const game of Object.keys(texts))
          this.addWatchFile(join(folder, `${game}.${locale}.md`));
      else this.warn(`${folder} is missing: the rules pages have no text`);
      return `export default ${JSON.stringify(texts ?? {})}`;
    },
  };
}
