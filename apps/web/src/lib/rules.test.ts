import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseRules, readRules } from '../../rules-text';
import { textFor } from './rules';
import { GAME_CATALOG } from '../catalog/games';

const folder = fileURLToPath(
  new URL('../../../../docs/rules/short', import.meta.url),
);

const good = `# Oyun

Amaç: kazanmak.

- Bir.
- İki.

## Karıştırılanlar

- Üç.
`;

describe('the format of the short rules', () => {
  it('reads goal, rules and what is mixed up', () => {
    expect(parseRules(good, 'x')).toEqual({
      goal: 'Amaç: kazanmak.',
      rules: ['Bir.', 'İki.'],
      mixedTitle: 'Karıştırılanlar',
      mixed: ['Üç.'],
    });
    expect(parseRules(good.replaceAll('\n', '\r\n'), 'x').rules).toHaveLength(
      2,
    );
  });

  it.each([
    ['no goal', good.replace('Amaç: kazanmak.', '')],
    ['no second list', good.replace('- Üç.', '')],
    ['a second paragraph', good.replace('- Bir.', 'Bir.\n\n- Bir.')],
    ['a third heading', `${good}\n## Daha\n\n- Dört.`],
    ['markup', good.replace('Bir.', '**Bir**.')],
    ['HTML', good.replace('Bir.', '<b>Bir</b>.')],
    ['a link', good.replace('Bir.', '[Bir](https://example.org).')],
    ['an empty file', ''],
  ])('stops the build at %s', (_, source) => {
    expect(() => parseRules(source, 'x.tr.md')).toThrow('x.tr.md');
  });
});

// The texts come with docs/short-rules. From then on every game needs both languages.
describe.runIf(existsSync(folder))('the short rules', () => {
  it.each(['tr', 'en'] as const)('cover every game in %s', (locale) => {
    const texts = readRules(folder, locale)!;
    // Batak and 101 have a text for each of their forms.
    const forms = ['batak-pairs', 'batak-spades', 'okey-101-pairs'];
    expect(Object.keys(texts).sort()).toEqual(
      [...GAME_CATALOG.map(({ gameId }) => gameId), ...forms].sort(),
    );
    const of = (form: string) => textFor(texts, 'batak', { form, hands: 5 });
    expect(of('auction')).toBe(texts['batak']);
    expect(of('pairs')).toBe(texts['batak-pairs']);
    expect(of('spades')).toBe(texts['batak-spades']);
    expect(textFor(texts, 'okey', null)).toBe(texts['okey']);
    const shown = JSON.stringify(texts).toLowerCase();
    for (const word of ['monopoly', 'ludo', 'battleship'])
      expect(shown).not.toContain(word);
    expect(shown).not.toMatch(/\buno\b/);
  });
});
