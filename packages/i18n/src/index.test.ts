import { describe, expect, test } from 'vitest';
import {
  isLocale,
  locales,
  messages,
  translate,
  withSuffix,
  type MessageKey,
} from './index';

function extractPlaceholders(value: string): string[] {
  return [...value.matchAll(/\{([a-zA-Z0-9_]+)(?:\|\w+)?\}/g)]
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
    expect(translate('tr', 'roomStartWith', { count: 3 })).toBe(
      '3 kişiyle başla',
    );
    expect(translate('en', 'roomStartWith', { count: 3 })).toBe('Start with 3');
    expect(translate('tr', 'roomStartWith', {})).toBe('{count} kişiyle başla');
    expect(translate('en', 'appName')).toBe('masa');
    expect(isLocale('tr')).toBe(true);
    expect(isLocale('en')).toBe(true);
    expect(isLocale('fr')).toBe(false);
  });

  test('Turkish names take the right ending', () => {
    const turn = (player: string) => translate('tr', 'turnOf', { player });
    expect(turn('Çağrı')).toBe("Sıra Çağrı'da");
    expect(turn('Umut')).toBe("Sıra Umut'ta");
    expect(turn('Bot 1')).toBe("Sıra Bot 1'de");
    expect(turn('Bot 3')).toBe("Sıra Bot 3'te");
    expect(translate('en', 'turnOf', { player: 'Umut' })).toBe("Umut's turn");
    expect(withSuffix('Ece', 'in')).toBe("Ece'nin");
    expect(withSuffix('Umut', 'in')).toBe("Umut'un");
    expect(withSuffix('Işıl', 'i')).toBe("Işıl'ı");
    expect(withSuffix('Gül', 'e')).toBe("Gül'e");
    expect(withSuffix('Şöhret', 'in')).toBe("Şöhret'in");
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
