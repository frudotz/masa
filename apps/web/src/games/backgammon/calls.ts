import type { Locale } from '@masa/i18n';
import type { Dice } from '@masa/game-backgammon';

/* What people call out over a Tavla board. Only names that everybody spells alike. */
const calls: Readonly<Record<string, string>> = {
  '1-1': 'hepyek',
  '2-2': 'dubara',
  '3-3': 'düse',
  '4-4': 'dörtcihar',
  '5-5': 'dübeş',
  '6-6': 'düşeş',
  '6-5': 'şeşbeş',
};

/** "6-5, şeşbeş" in Turkish, the higher die first; the numbers alone elsewhere. */
export function rollName(locale: Locale, [a, b]: Dice): string {
  const roll = `${Math.max(a, b)}-${Math.min(a, b)}`;
  const call = locale === 'tr' ? calls[roll] : undefined;
  return call ? `${roll}, ${call}` : roll;
}
