import { receive } from './chat';
import { createToastController } from '@masa/ui';
import { Storage } from '@masa/storage';
import { get, writable } from 'svelte/store';
import type { Options, Runtime, Snapshot } from '../../runtime';
import { tLocale } from '../i18n';
import { preferences, preferencesReady } from '../preferences/preferences';
import { consentAfter, type Consent } from './status';
import { roomFetch, roomService } from './service';

export const toastController = createToastController();

/** Null in a build without an address: online play is then off. */
export const ROOM_SERVICE = roomService(import.meta.env.VITE_ROOM_SERVICE);

/* Two runtimes: a match on this device leaves the seat in a room as it is. Both load on demand,
   because they bring the rules of every game. */
const local = writable<Snapshot | null>(null);
const online = writable<Snapshot | null>(null);
export const localTable = { subscribe: local.subscribe };
const consent = writable<Consent>(null);
online.subscribe((snapshot) =>
  consent.update((last) => (snapshot ? consentAfter(snapshot, last) : null)),
);
export const removalConsent = { subscribe: consent.subscribe };
export const onlineTable = { subscribe: online.subscribe };

/** Keeps the match of this visit where the browser refuses to store anything. */
class MemoryStorage extends Storage {
  private readonly values = new Map<string, unknown>();
  constructor() {
    super(null as unknown as IDBFactory);
  }
  override async update<T>(
    key: string,
    change?: (old: T | undefined) => T | undefined,
  ): Promise<T | undefined> {
    let value = structuredClone(this.values.get(key)) as T | undefined;
    if (!change) return value;
    value = change(value);
    if (value === undefined) this.values.delete(key);
    else this.values.set(key, structuredClone(value));
    return value;
  }
}
async function deviceStorage(): Promise<Storage> {
  try {
    const storage = new Storage();
    await storage.update('probe');
    return storage;
  } catch {
    return new MemoryStorage();
  }
}

function once(
  into: typeof local,
  options: () => Promise<Options>,
  ready: (runtime: Runtime) => void = () => undefined,
): () => Promise<Runtime> {
  let loading: Promise<Runtime> | null = null;
  return () =>
    (loading ??= Promise.all([import('../../runtime'), options()])
      .then(([{ Runtime }, chosen]) => {
        const runtime = new Runtime(chosen);
        runtime.subscribe((snapshot) => into.set(snapshot));
        ready(runtime);
        return runtime;
      })
      .catch((error: unknown) => {
        loading = null;
        throw error;
      }));
}

export const localRuntime = once(local, async () => ({
  paced: true,
  thinkMs: 650,
  storage: await deviceStorage(),
}));

/** An open table follows the choice about addresses at once, not only the next one. */
function followLink(runtime: Runtime): void {
  let last: string | null = null;
  preferences.subscribe(({ relayOnly, allowRelayFallback }) => {
    const next = `${relayOnly} ${allowRelayFallback}`;
    if (last !== null && last !== next) runtime.relink();
    last = next;
  });
}

export const onlineRuntime = once(
  online,
  async () => {
    if (!ROOM_SERVICE) throw new Error('Online play is off');
    // The choice about addresses must be known before the first connection.
    await preferencesReady;
    return {
      service: ROOM_SERVICE,
      onChat: receive,
      onNotice: (notice) =>
        toastController.push(
          tLocale(
            get(preferences).locale,
            notice === 'rate' ? 'errRate' : 'startTimeout',
          ),
          'warn',
        ),
      fetch: roomFetch,
      paced: true,
      link: () => {
        const { relayOnly, allowRelayFallback } = get(preferences);
        return relayOnly
          ? { relay: true, rtc: null }
          : { relay: allowRelayFallback };
      },
    };
  },
  followLink,
);
