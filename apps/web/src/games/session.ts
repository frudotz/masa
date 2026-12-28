import { get, writable } from 'svelte/store';
import type { ConnectionSeat } from '../lib/connection/types';
import { preferences } from '../lib/preferences/preferences';
import type { MatchFeed } from './feed';
import { startLocal } from './local';
import type { Outcome } from './types';

/** The match on the table. It outlives the table screen, so that settings can be opened. */
export interface Session {
  readonly gameId: string;
  /** By seat of the rules. */
  readonly names: readonly string[];
  readonly shared: boolean;
  readonly feed: MatchFeed;
}

/** What the end screen shows. */
export interface FinishedMatch {
  readonly gameId: string;
  readonly names: readonly string[];
  readonly shared: boolean;
  readonly seat: number | null;
  readonly view: unknown;
  readonly outcome: Outcome;
}

const current = writable<Session | null>(null);
const finished = writable<FinishedMatch | null>(null);

export const session = { subscribe: current.subscribe };
export const finishedMatch = { subscribe: finished.subscribe };

/**
 * The seam for the online runtime: it decides here where the feed comes from. Today every match
 * runs on this device, and a bot plays each seat that is not local.
 */
export async function openSession(
  gameId: string,
  seats: readonly ConnectionSeat[],
  shared: readonly string[] | null,
): Promise<void> {
  closeSession();
  finished.set(null);
  const names = shared ?? seats.map(({ name }) => name);
  const feed = await startLocal(gameId, {
    players: names.length,
    seat: shared
      ? 'shared'
      : Math.max(
          0,
          seats.findIndex(({ isLocal }) => isLocal),
        ),
    pace: get(preferences).reducedMotion ? 30 : 650,
  });
  closeSession();
  current.set({ gameId, names, shared: shared !== null, feed });
}

export function closeSession(): void {
  get(current)?.feed.stop();
  current.set(null);
}

export function finishSession(match: FinishedMatch): void {
  finished.set(match);
  closeSession();
}
