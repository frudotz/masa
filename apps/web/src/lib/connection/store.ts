import { createToastController } from '@masa/ui';
import { writable } from 'svelte/store';
import { createFakeConnectionAdapter } from './fake-adapter';
import type { ConnectionAdapter, ConnectionSnapshot } from './types';

export const toastController = createToastController();

const adapter: ConnectionAdapter = createFakeConnectionAdapter();
const internalStore = writable<ConnectionSnapshot>(adapter.getSnapshot());
adapter.subscribe((next) => {
  internalStore.set(next);
});

export const connection = {
  adapter,
  subscribe: internalStore.subscribe,
};
