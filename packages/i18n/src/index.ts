import { en } from './en';
import { tr } from './tr';

export type Locale = 'tr' | 'en';
export type MessageKey = keyof typeof tr;

type AssertEqualKeys<A, B> =
  Exclude<keyof A, keyof B> extends never
    ? Exclude<keyof B, keyof A> extends never
      ? true
      : never
    : never;

// Compile-time check that Turkish and English define the exact same key set.
const _localeKeyParityCheck: AssertEqualKeys<typeof tr, typeof en> = true;
void _localeKeyParityCheck;

export const locales: readonly Locale[] = ['tr', 'en'] as const;

export const messages: Record<Locale, Record<MessageKey, string>> = {
  tr,
  en,
};

export function isLocale(value: unknown): value is Locale {
  return value === 'tr' || value === 'en';
}

export function translate(
  locale: Locale,
  key: MessageKey,
  params?: Readonly<Record<string, string | number>>,
): string {
  const template = messages[locale][key];
  if (!params) return template;
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, name: string) => {
    if (Object.hasOwn(params, name)) {
      return String(params[name]);
    }
    return match;
  });
}
