import tseslint from 'typescript-eslint';
import root from '../../eslint.config.mjs';

export default [
  ...root,
  {
    // Runes modules are read by the Svelte parser, which needs a parser for TypeScript.
    files: ['**/*.svelte.ts'],
    languageOptions: { parserOptions: { parser: tseslint.parser } },
  },
  {
    // svelte-check knows the browser's names; this rule does not.
    files: ['**/*.svelte', '**/*.svelte.ts'],
    rules: { 'no-undef': 'off' },
  },
];
