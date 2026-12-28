import { get, writable } from 'svelte/store';
import type { MatchFeed } from './feed';
import type { Outcome } from './types';

/** The match on the table. It outlives the table screen, so that settings can be opened. */
export interface Session {
  /** Another match has another key. */
  readonly key: string;
  readonly gameId: string;
  /** By seat of the rules. */
  readonly names: readonly string[];
  readonly shared: boolean;
  /** Set for a match in a room. */
  readonly room: string | null;
  readonly feed: MatchFeed;
}

/** What the end screen shows. */
export interface FinishedMatch {
  readonly key: string;
  readonly gameId: string;
  readonly names: readonly string[];
  readonly shared: boolean;
  readonly room: string | null;
  readonly seat: number | null;
  readonly view: unknown;
  readonly outcome: Outcome;
  /** Matches won at this table, by seat. */
  readonly wins: readonly number[];
  /** A fleet match without a winner: for which of the two reasons. */
  readonly verdict: 'no-result' | 'not-verified' | null;
}

const current = writable<Session | null>(null);
const finished = writable<FinishedMatch | null>(null);

export const session = { subscribe: current.subscribe };
export const finishedMatch = { subscribe: finished.subscribe };

export function openSession(next: Session): void {
  closeSession();
  finished.set(null);
  current.set(next);
}

export function closeSession(): void {
  get(current)?.feed.stop();
  current.set(null);
}

export function finishSession(match: FinishedMatch): void {
  finished.set(match);
  closeSession();
}
