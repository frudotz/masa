import { hasName } from './name';
import type { Locale } from '@masa/i18n';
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

  return {
    locale: 'tr',
    reducedMotion,
    soundEnabled: false,
    allowRelayFallback: true,
    relayOnly: false,
    nickname: 'Oyuncu',
    named: false,
    chatEnabled: true,
  };
}

function applyToDocument(prefs: UserPreferences): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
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

/** What the player changed while the stored choices were not read yet. Null from then on. */
let early: Partial<UserPreferences> | null =
  typeof window === 'undefined' ? null : {};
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
  // A reset in the meantime counts more than what was stored.
  if (!early) return markSaved();
  // Only what was changed is newer than what the database holds.
  const changes = early;
  early = null;
  const merged = change(sanitizePreferences(stored, defaults), changes);
  applyToDocument(merged);
  internalStore.set({
    ...merged,
    storageBackend: storage.backend,
    hydrated: true,
  });
  if (Object.keys(changes).length > 0) persist(merged);
  else markSaved();
}

/** Resolves once the stored choices are read. Nothing may connect before that. */
export const preferencesReady: Promise<void> =
  typeof window === 'undefined' ? Promise.resolve() : hydrate();

function track(write: Promise<void>): void {
  pendingWrites++;
  markSaved();
  void write.finally(() => {
    pendingWrites--;
    markSaved();
  });
}

function change(
  current: UserPreferences,
  patch: Partial<UserPreferences>,
): UserPreferences {
  const nickname = patch.nickname?.slice(0, 24);
  return {
    locale: patch.locale ?? current.locale,
    reducedMotion: patch.reducedMotion ?? current.reducedMotion,
    soundEnabled: patch.soundEnabled ?? current.soundEnabled,
    allowRelayFallback: patch.allowRelayFallback ?? current.allowRelayFallback,
    relayOnly: patch.relayOnly ?? current.relayOnly,
    chatEnabled: patch.chatEnabled ?? current.chatEnabled,
    named: nickname === undefined ? current.named : hasName(nickname),
    nickname: nickname ?? current.nickname,
  };
}

function persist(prefs: UserPreferences): void {
  const nickname = prefs.nickname.trim() || defaults.nickname;
  track(
    storage.write({ ...prefs, nickname }).then((backend) => {
      internalStore.update((cur) => ({ ...cur, storageBackend: backend }));
    }),
  );
}

function updateAndPersist(patch: Partial<UserPreferences>): void {
  const current = get(internalStore);
  const next = change(current, patch);
  applyToDocument(next);
  internalStore.set({ ...current, ...next });
  // The rest is not known yet, and writing it now would replace what is stored.
  if (early) early = { ...early, ...patch };
  else persist(next);
}

export const preferences = {
  subscribe: internalStore.subscribe,
  getSnapshot: (): PreferencesState => get(internalStore),
  setLocale: (locale: Locale): void => updateAndPersist({ locale }),
  setReducedMotion: (reducedMotion: boolean): void =>
    updateAndPersist({ reducedMotion }),
  setSoundEnabled: (soundEnabled: boolean): void =>
    updateAndPersist({ soundEnabled }),
  setAllowRelayFallback: (allowRelayFallback: boolean): void =>
    updateAndPersist({ allowRelayFallback }),
  setRelayOnly: (relayOnly: boolean): void => updateAndPersist({ relayOnly }),
  setChatEnabled: (chatEnabled: boolean): void =>
    updateAndPersist({ chatEnabled }),
  setNickname: (nickname: string): void => updateAndPersist({ nickname }),
  reset: (): void => {
    early = null;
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
