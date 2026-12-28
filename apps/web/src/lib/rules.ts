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
