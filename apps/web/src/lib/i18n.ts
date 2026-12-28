import { translate, type Locale, type MessageKey } from '@masa/i18n';

export function tLocale(
  locale: Locale,
  key: MessageKey,
  params?: Readonly<Record<string, string | number>>,
): string {
  return translate(locale, key, params);
}
