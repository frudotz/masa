import type { Options } from '@masa/game-sdk';
import type { Locale } from '@masa/i18n';
import type { RulesText } from '../../rules-text';

type Texts = Readonly<Record<string, RulesText>>;

const sources: Readonly<Record<Locale, () => Promise<{ default: Texts }>>> = {
  tr: () => import('virtual:masa-rules/tr'),
  en: () => import('virtual:masa-rules/en'),
};

/** The short rules of all games in one language, in a chunk of their own. */
export const loadRules = async (locale: Locale): Promise<Texts> =>
  (await sources[locale]()).default;

/** A form that is played differently has a text of its own, `<game>-<value of the option>`. */
export const textFor = (texts: Texts, gameId: string, rules: Options | null) =>
  Object.values(rules ?? {})
    .map((value) => texts[`${gameId}-${value}`])
    .find(Boolean) ?? texts[gameId];
