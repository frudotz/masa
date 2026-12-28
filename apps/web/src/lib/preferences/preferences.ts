import type { Locale } from '@masa/i18n';
import type { Theme } from '@masa/ui';
import { get, writable } from 'svelte/store';
import {
  createPreferencesStorage,
  sanitizePreferences,
  type StorageBackend,
  type UserPreferences,
} from './storage';

export interface PreferencesState extends UserPreferences {
  readonly storageBackend: StorageBackend;
  readonly hydrated: boolean;
}

function detectSystemDefaults(): UserPreferences {
  const reducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const prefersLight =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: light)').matches;

  return {
    locale: 'tr',
    theme: prefersLight ? 'light' : 'dark',
    reducedMotion,
    soundEnabled: true,
    allowRelayFallback: true,
    nickname: 'Oyuncu',
  };
}

function applyToDocument(prefs: UserPreferences): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset['theme'] = prefs.theme;
  root.dataset['reducedMotion'] = prefs.reducedMotion ? 'true' : 'false';
  root.lang = prefs.locale;
}

const storage = createPreferencesStorage();
const defaults = detectSystemDefaults();

const internalStore = writable<PreferencesState>({
  ...defaults,
  storageBackend: 'indexeddb',
  hydrated: false,
});

applyToDocument(defaults);

let changedByUser = false;
let pendingWrites = 0;

/** `true` once every change is durable. Shown on the root element for tests and diagnostics. */
function markSaved(): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset['preferencesSaved'] = String(
    pendingWrites === 0,
  );
}

async function hydrate(): Promise<void> {
  const stored = await storage.read();
  const current = get(internalStore);
  // A change made while the database was opening is newer than what it holds.
  const merged =
    stored && !changedByUser
      ? sanitizePreferences(stored, defaults)
      : {
          locale: current.locale,
          theme: current.theme,
          reducedMotion: current.reducedMotion,
          soundEnabled: current.soundEnabled,
          allowRelayFallback: current.allowRelayFallback,
          nickname: current.nickname,
        };
  applyToDocument(merged);
  internalStore.set({
    ...merged,
    storageBackend: storage.backend,
    hydrated: true,
  });
  markSaved();
}

if (typeof window !== 'undefined') {
  void hydrate();
}

function track(write: Promise<void>): void {
  pendingWrites++;
  markSaved();
  void write.finally(() => {
    pendingWrites--;
    markSaved();
  });
}

function updateAndPersist(patch: Partial<UserPreferences>): void {
  changedByUser = true;
  let nextPrefs: UserPreferences | null = null;
  internalStore.update((current) => {
    const merged: UserPreferences = {
      locale: patch.locale ?? current.locale,
      theme: patch.theme ?? current.theme,
      reducedMotion: patch.reducedMotion ?? current.reducedMotion,
      soundEnabled: patch.soundEnabled ?? current.soundEnabled,
      allowRelayFallback:
        patch.allowRelayFallback ?? current.allowRelayFallback,
      nickname:
        patch.nickname !== undefined
          ? patch.nickname.slice(0, 24)
          : current.nickname,
    };
    nextPrefs = merged;
    applyToDocument(merged);
    return {
      ...current,
      ...merged,
    };
  });

  if (nextPrefs) {
    const toWrite: UserPreferences = {
      ...(nextPrefs as UserPreferences),
      nickname:
        (nextPrefs as UserPreferences).nickname.trim() || defaults.nickname,
    };
    track(
      storage.write(toWrite).then((backend) => {
        internalStore.update((cur) => ({ ...cur, storageBackend: backend }));
      }),
    );
  }
}

export const preferences = {
  subscribe: internalStore.subscribe,
  getSnapshot: (): PreferencesState => get(internalStore),
  setLocale: (locale: Locale): void => updateAndPersist({ locale }),
  setTheme: (theme: Theme): void => updateAndPersist({ theme }),
  setReducedMotion: (reducedMotion: boolean): void =>
    updateAndPersist({ reducedMotion }),
  setSoundEnabled: (soundEnabled: boolean): void =>
    updateAndPersist({ soundEnabled }),
  setAllowRelayFallback: (allowRelayFallback: boolean): void =>
    updateAndPersist({ allowRelayFallback }),
  setNickname: (nickname: string): void => updateAndPersist({ nickname }),
  reset: (): void => {
    changedByUser = true;
    const fresh = detectSystemDefaults();
    applyToDocument(fresh);
    internalStore.set({
      ...fresh,
      storageBackend: storage.backend,
      hydrated: true,
    });
    track(
      storage.clear().then(() => {
        internalStore.update((cur) => ({
          ...cur,
          storageBackend: storage.backend,
        }));
      }),
    );
  },
};
