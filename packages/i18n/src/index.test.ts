import { describe, expect, test } from 'vitest';
import {
  isLocale,
  locales,
  messages,
  translate,
  type MessageKey,
} from './index';

function extractPlaceholders(value: string): string[] {
  return [...value.matchAll(/\{([a-zA-Z0-9_]+)\}/g)]
    .map((m) => m[1] ?? '')
    .sort();
}

describe('@masa/i18n', () => {
  test('translations cover the exact same sorted keys and are non-empty in both locales', () => {
    const trKeys = Object.keys(messages.tr).sort();
    const enKeys = Object.keys(messages.en).sort();
    expect(enKeys).toEqual(trKeys);
    expect(locales).toEqual(['tr', 'en']);

    for (const locale of locales) {
      for (const [key, value] of Object.entries(messages[locale])) {
        expect(value.trim(), `${locale}.${key} must be non-empty`).not.toBe('');
      }
    }
  });

  test('interpolation placeholders match between tr and en for every key', () => {
    for (const key of Object.keys(messages.tr) as MessageKey[]) {
      const trParams = extractPlaceholders(messages.tr[key]);
      const enParams = extractPlaceholders(messages.en[key]);
      expect(enParams, `placeholder mismatch for key "${key}"`).toEqual(
        trParams,
      );
    }
  });

  test('translate interpolates named placeholders without altering unmatched tokens', () => {
    expect(translate('tr', 'lobbySeatsTitle', { occupied: 2, max: 4 })).toBe(
      'Koltuklar (2/4)',
    );
    expect(translate('en', 'lobbySeatsTitle', { occupied: 2, max: 4 })).toBe(
      'Seats (2/4)',
    );
    expect(translate('en', 'appName')).toBe('Masa');
    expect(isLocale('tr')).toBe(true);
    expect(isLocale('en')).toBe(true);
    expect(isLocale('fr')).toBe(false);
  });

  test('contains mandatory ADR-0002, ADR-0008, and legal notices without forbidden claims', () => {
    expect(messages.tr.noticeCardHostBody).toBe(
      'Kartları oda kurucusunun cihazı dağıtır. Kurucu isterse herkesin elini görebilir.',
    );
    expect(messages.tr.noticeFleetBody).toBe(
      'Filonun yeri maç bitene kadar cihazında kalır. Maç sonunda iki yerleşim karşılaştırılır.',
    );
    expect(messages.tr.manualLimitWarning).toBe(
      'Sunucusuz bağlantı her ağda çalışmaz. Bağlanamazsanız oda koduyla oynamayı deneyin.',
    );
    expect(messages.tr.aboutCopyrightLine).toBe(
      'Masa, Copyright (C) 2026 frudotz',
    );
    expect(messages.en.aboutAttributionLine).toBe('Based on Masa by frudotz');

    const forbidden = [
      'cheat-proof',
      'secure shuffle',
      'fair play guaranteed',
      'monopoly',
      'uno',
      'ludo',
      'battleship',
    ];
    for (const locale of locales) {
      for (const [key, value] of Object.entries(messages[locale])) {
        const lower = value.toLowerCase();
        for (const term of forbidden) {
          expect(
            lower.includes(term),
            `${locale}.${key} must not contain "${term}"`,
          ).toBe(false);
        }
      }
    }
  });
});
