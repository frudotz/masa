import type { ChatLine } from '@masa/network';
import { get, writable } from 'svelte/store';
import { preferences } from '../preferences/preferences';

const lines = writable<readonly ChatLine[]>([]);
const muted = writable<readonly number[]>([]);
const unread = writable(false);

export function receive(line: ChatLine | null) {
  if (!line) {
    lines.set([]);
    muted.set([]);
    unread.set(false);
  } else if (get(preferences).chatEnabled && !get(muted).includes(line.seat)) {
    unread.set(true);
    lines.update((old) => [...old.slice(-99), line]);
  }
}

preferences.subscribe((prefs) => {
  if (!prefs.chatEnabled) receive(null);
});

export const chat = { lines, muted, unread };
