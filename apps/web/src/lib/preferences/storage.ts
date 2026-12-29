import { isLocale, type Locale } from '@masa/i18n';

export interface UserPreferences {
  readonly locale: Locale;
  readonly reducedMotion: boolean;
  readonly soundEnabled: boolean;
  readonly allowRelayFallback: boolean;
  /** Never connect directly, so that the others do not see this device's network address. */
  readonly relayOnly: boolean;
  readonly chatEnabled: boolean;
  readonly named: boolean;
  readonly nickname: string;
}

export type StorageBackend = 'indexeddb' | 'memory-fallback';

export interface PreferencesStorageAdapter {
  readonly backend: StorageBackend;
  read(): Promise<Partial<UserPreferences> | null>;
  write(prefs: UserPreferences): Promise<StorageBackend>;
  clear(): Promise<void>;
}

const DB_NAME = 'masa-preferences';
const DB_VERSION = 1;
const STORE_NAME = 'kv';
const PREFS_KEY = 'user-preferences-v1';

export function sanitizePreferences(
  raw: unknown,
  fallback: UserPreferences,
): UserPreferences {
  if (!raw || typeof raw !== 'object') {
    return { ...fallback };
  }
  const obj = raw as Record<string, unknown>;
  const nicknameRaw =
    typeof obj['nickname'] === 'string'
      ? obj['nickname'].trim().slice(0, 24)
      : '';
  return {
    locale: isLocale(obj['locale']) ? obj['locale'] : fallback.locale,
    reducedMotion:
      typeof obj['reducedMotion'] === 'boolean'
        ? obj['reducedMotion']
        : fallback.reducedMotion,
    soundEnabled:
      typeof obj['soundEnabled'] === 'boolean'
        ? obj['soundEnabled']
        : fallback.soundEnabled,
    allowRelayFallback:
      typeof obj['allowRelayFallback'] === 'boolean'
        ? obj['allowRelayFallback']
        : fallback.allowRelayFallback,
    relayOnly:
      typeof obj['relayOnly'] === 'boolean'
        ? obj['relayOnly']
        : fallback.relayOnly,
    chatEnabled:
      typeof obj['chatEnabled'] === 'boolean'
        ? obj['chatEnabled']
        : fallback.chatEnabled,
    named: !!nicknameRaw && (nicknameRaw !== 'Oyuncu' || obj['named'] === true),
    nickname: nicknameRaw || fallback.nickname,
  };
}

function openPreferencesDb(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = factory.open(DB_NAME, DB_VERSION);
    } catch (error) {
      reject(error);
      return;
    }

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('IndexedDB open failed'));
    request.onblocked = () => reject(new Error('IndexedDB open blocked'));
  });
}

export function createPreferencesStorage(
  idbFactory?: IDBFactory | null,
): PreferencesStorageAdapter {
  let memoryCache: UserPreferences | null = null;
  let activeBackend: StorageBackend = 'indexeddb';
  // One open connection keeps the time between a change and its transaction short.
  let connection: Promise<IDBDatabase> | null = null;

  function resolveFactory(): IDBFactory | null {
    if (idbFactory !== undefined) return idbFactory;
    if (typeof globalThis === 'undefined') return null;
    try {
      return 'indexedDB' in globalThis && globalThis.indexedDB
        ? globalThis.indexedDB
        : null;
    } catch {
      return null;
    }
  }

  async function withStore<T>(
    mode: IDBTransactionMode,
    run: (store: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T> {
    const factory = resolveFactory();
    if (!factory) {
      throw new Error('IndexedDB unavailable');
    }
    connection ??= openPreferencesDb(factory).then((db) => {
      const forget = () => {
        connection = null;
      };
      db.onclose = forget;
      db.onversionchange = () => {
        db.close();
        forget();
      };
      return db;
    });
    try {
      const db = await connection;
      return await new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, mode);
        const req = run(tx.objectStore(STORE_NAME));
        // A successful request can still be rolled back. Only `complete` is durable.
        tx.oncomplete = () => resolve(req.result);
        tx.onabort = () =>
          reject(tx.error ?? new Error('IndexedDB transaction aborted'));
      });
    } catch (error) {
      connection = null;
      throw error;
    }
  }

  return {
    get backend(): StorageBackend {
      return activeBackend;
    },

    async read(): Promise<Partial<UserPreferences> | null> {
      try {
        const stored = await withStore<unknown>('readonly', (store) =>
          store.get(PREFS_KEY),
        );
        activeBackend = 'indexeddb';
        if (stored && typeof stored === 'object') {
          return stored as Partial<UserPreferences>;
        }
        return null;
      } catch {
        activeBackend = 'memory-fallback';
        return memoryCache;
      }
    },

    async write(prefs: UserPreferences): Promise<StorageBackend> {
      memoryCache = { ...prefs };
      try {
        await withStore('readwrite', (store) =>
          store.put({ ...prefs }, PREFS_KEY),
        );
        activeBackend = 'indexeddb';
      } catch {
        activeBackend = 'memory-fallback';
      }
      return activeBackend;
    },

    async clear(): Promise<void> {
      memoryCache = null;
      try {
        await withStore('readwrite', (store) => store.delete(PREFS_KEY));
        activeBackend = 'indexeddb';
      } catch {
        activeBackend = 'memory-fallback';
      }
    },
  };
}
