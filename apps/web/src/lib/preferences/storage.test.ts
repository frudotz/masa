import { describe, expect, test } from 'vitest';
import {
  createPreferencesStorage,
  sanitizePreferences,
  type UserPreferences,
} from './storage';

const DEFAULTS: UserPreferences = {
  locale: 'tr',
  reducedMotion: false,
  soundEnabled: true,
  allowRelayFallback: true,
  relayOnly: false,
  named: false,
  chatEnabled: true,
  nickname: 'Oyuncu',
};

describe('preferences storage with IndexedDB and fallback', () => {
  test('falls back cleanly to in-memory storage when IndexedDB is unavailable', async () => {
    const storage = createPreferencesStorage(null);
    expect(await storage.read()).toBeNull();
    expect(storage.backend).toBe('memory-fallback');

    const updated: UserPreferences = {
      ...DEFAULTS,
      locale: 'en',
      reducedMotion: true,
      nickname: 'Ada',
    };
    const backend = await storage.write(updated);
    expect(backend).toBe('memory-fallback');
    expect(await storage.read()).toEqual(updated);

    await storage.clear();
    expect(await storage.read()).toBeNull();
  });

  test('falls back cleanly when IndexedDB.open throws a SecurityError', async () => {
    const brokenFactory = {
      open() {
        throw new Error('SecurityError: storage blocked');
      },
    } as unknown as IDBFactory;

    const storage = createPreferencesStorage(brokenFactory);
    const backend = await storage.write({ ...DEFAULTS, locale: 'en' });
    expect(backend).toBe('memory-fallback');
    expect((await storage.read())?.locale).toBe('en');
  });

  test('reads and writes via a working IDBFactory implementation', async () => {
    const storeMap = new Map<string, unknown>();
    let abortNext = false;

    const mockFactory = {
      open() {
        const req: Record<string, unknown> = {};
        const db = {
          objectStoreNames: {
            contains: () => true,
          },
          createObjectStore() {},
          transaction() {
            const tx: Record<string, unknown> = {};
            // The transaction completes after its request, or aborts when told to.
            setTimeout(() => {
              const outcome = abortNext ? 'onabort' : 'oncomplete';
              abortNext = false;
              (tx[outcome] as (() => void) | undefined)?.();
            });
            return Object.assign(tx, {
              objectStore() {
                return {
                  get(key: string) {
                    const getReq: Record<string, unknown> = {};
                    queueMicrotask(() => {
                      getReq['result'] = storeMap.get(key);
                      (getReq['onsuccess'] as (() => void) | undefined)?.();
                    });
                    return getReq;
                  },
                  put(val: unknown, key: string) {
                    const putReq: Record<string, unknown> = {};
                    queueMicrotask(() => {
                      storeMap.set(key, val);
                      (putReq['onsuccess'] as (() => void) | undefined)?.();
                    });
                    return putReq;
                  },
                  delete(key: string) {
                    const delReq: Record<string, unknown> = {};
                    queueMicrotask(() => {
                      storeMap.delete(key);
                      (delReq['onsuccess'] as (() => void) | undefined)?.();
                    });
                    return delReq;
                  },
                };
              },
            });
          },
          close() {},
        };
        queueMicrotask(() => {
          req['result'] = db;
          (req['onsuccess'] as (() => void) | undefined)?.();
        });
        return req;
      },
    } as unknown as IDBFactory;

    const storage = createPreferencesStorage(mockFactory);
    const written = await storage.write({ ...DEFAULTS, locale: 'en' });
    expect(written).toBe('indexeddb');
    expect(storage.backend).toBe('indexeddb');
    expect((await storage.read())?.locale).toBe('en');

    await storage.clear();
    expect(await storage.read()).toBeNull();

    // A request that succeeded inside an aborted transaction was not saved.
    abortNext = true;
    expect(await storage.write({ ...DEFAULTS, locale: 'en' })).toBe(
      'memory-fallback',
    );
  });

  test('sanitizePreferences rejects invalid values and keeps safe defaults', () => {
    expect(
      sanitizePreferences(
        { locale: 'de', reducedMotion: 'yes', nickname: '   ' },
        DEFAULTS,
      ),
    ).toEqual(DEFAULTS);
  });
});

test('a legacy default still needs a name, an explicit choice survives reload', () => {
  expect(sanitizePreferences({ nickname: 'Oyuncu' }, DEFAULTS).named).toBe(
    false,
  );
  expect(sanitizePreferences({ nickname: 'Ada' }, DEFAULTS).named).toBe(true);
  expect(
    sanitizePreferences(
      { ...DEFAULTS, named: true, chatEnabled: false },
      DEFAULTS,
    ),
  ).toMatchObject({ named: true, chatEnabled: false });
});
