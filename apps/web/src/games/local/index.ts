import type { MatchFeed } from '../feed';
import type { LocalOptions } from './local-match';

type Start = (options: LocalOptions) => MatchFeed;

const starters: Readonly<Record<string, () => Promise<Start>>> = {
  'race-board': async () => (await import('./race-board')).start,
  checkers: async () => (await import('./checkers')).start,
  chess: async () => (await import('./chess')).start,
  fleet: async () => (await import('./fleet')).start,
  'color-cards': async () => (await import('./color-cards')).start,
};

/** Starts a match on this device with the real rules. Loads the rules of that one game only. */
export async function startLocal(
  gameId: string,
  options: LocalOptions,
): Promise<MatchFeed> {
  const load = starters[gameId];
  if (!load) throw new Error(`Unknown game: ${gameId}`);
  return (await load())(options);
}
