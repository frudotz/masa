import type { Locale } from './i18n.ts';

export type Theme = 'dark' | 'light' | 'amoled';

interface StoredPreferences {
  locale: Locale;
  theme: Theme;
  reducedMotion: boolean;
  soundEnabled: boolean;
  relayOnly: boolean;
}

const STORAGE_KEY = 'party-platform:r03:prefs:v1';

const DEFAULTS: StoredPreferences = {
  locale: 'en',
  theme: 'dark',
  reducedMotion: false,
  soundEnabled: true,
  relayOnly: false
};

function readInitialPreferences(): StoredPreferences {
  if (typeof window === 'undefined') return { ...DEFAULTS };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const systemReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!raw) {
      return { ...DEFAULTS, reducedMotion: systemReduced };
    }
    const parsed = JSON.parse(raw) as Partial<StoredPreferences>;
    return {
      locale: parsed.locale === 'tr' ? 'tr' : 'en',
      theme: parsed.theme === 'light' || parsed.theme === 'amoled' ? parsed.theme : 'dark',
      reducedMotion: typeof parsed.reducedMotion === 'boolean' ? parsed.reducedMotion : systemReduced,
      soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
      relayOnly: typeof parsed.relayOnly === 'boolean' ? parsed.relayOnly : false
    };
  } catch {
    return { ...DEFAULTS };
  }
}

class PreferencesStore {
  locale = $state<Locale>(DEFAULTS.locale);
  theme = $state<Theme>(DEFAULTS.theme);
  reducedMotion = $state<boolean>(DEFAULTS.reducedMotion);
  soundEnabled = $state<boolean>(DEFAULTS.soundEnabled);
  relayOnly = $state<boolean>(DEFAULTS.relayOnly);

  constructor() {
    const initial = readInitialPreferences();
    this.locale = initial.locale;
    this.theme = initial.theme;
    this.reducedMotion = initial.reducedMotion;
    this.soundEnabled = initial.soundEnabled;
    this.relayOnly = initial.relayOnly;
    this.applyToDocument();
  }

  private persist(): void {
    this.applyToDocument();
    if (typeof window === 'undefined') return;
    try {
      const data: StoredPreferences = {
        locale: this.locale,
        theme: this.theme,
        reducedMotion: this.reducedMotion,
        soundEnabled: this.soundEnabled,
        relayOnly: this.relayOnly
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Ignore quota / private browsing errors
    }
  }

  applyToDocument(): void {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.dataset.theme = this.theme;
    root.dataset.reducedMotion = this.reducedMotion ? 'true' : 'false';
    root.lang = this.locale;
  }

  setLocale(locale: Locale): void {
    this.locale = locale;
    this.persist();
  }

  setTheme(theme: Theme): void {
    this.theme = theme;
    this.persist();
  }

  setReducedMotion(value: boolean): void {
    this.reducedMotion = value;
    this.persist();
  }

  setSoundEnabled(value: boolean): void {
    this.soundEnabled = value;
    this.persist();
  }

  setRelayOnly(value: boolean): void {
    this.relayOnly = value;
    this.persist();
  }

  reset(): void {
    this.locale = DEFAULTS.locale;
    this.theme = DEFAULTS.theme;
    this.reducedMotion =
      typeof window !== 'undefined'
        ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
        : false;
    this.soundEnabled = DEFAULTS.soundEnabled;
    this.relayOnly = DEFAULTS.relayOnly;
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
    }
    this.applyToDocument();
  }
}

export const preferences = new PreferencesStore();
