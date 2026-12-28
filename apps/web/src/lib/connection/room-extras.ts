import { get, writable } from 'svelte/store';

/**
 * What the screens already show but `ConnectionSnapshot` cannot say yet. The online runtime (P-06)
 * should move these fields into the snapshot and the two answers into the adapter. Until then the
 * trial room sets them. `apps/web/src/games/README.md` lists the wishes.
 */
export interface RoomExtras {
  /** People who knocked and wait for an answer. */
  readonly knocks: readonly { readonly id: string; readonly name: string }[];
  /** This device in front of somebody else's door. */
  readonly door: 'none' | 'waiting' | 'refused';
  /** The player whose move does not arrive although the connection stands (`match.stalled`). */
  readonly stalledSeatName: string | null;
  /** Matches won at this table since the room opened, by name. */
  readonly tally: readonly { readonly name: string; readonly wins: number }[];
}

const empty: RoomExtras = {
  knocks: [],
  door: 'none',
  stalledSeatName: null,
  tally: [],
};
const store = writable<RoomExtras>(empty);

export const roomExtras = {
  subscribe: store.subscribe,
  set: (patch: Partial<RoomExtras>): void =>
    store.update((now) => ({ ...now, ...patch })),
  answerKnock: (id: string): void =>
    store.update((now) => ({
      ...now,
      knocks: now.knocks.filter((knock) => knock.id !== id),
    })),
  /** Counts a finished match for everybody at the table. */
  countMatch(names: readonly string[], winners: readonly number[]): void {
    const { tally } = get(store);
    const rows = new Map(tally.map(({ name, wins }) => [name, wins]));
    names.forEach((name, seat) =>
      rows.set(name, (rows.get(name) ?? 0) + Number(winners.includes(seat))),
    );
    store.update((now) => ({
      ...now,
      tally: [...rows]
        .map(([name, wins]) => ({ name, wins }))
        .sort((a, b) => b.wins - a.wins),
    }));
  },
  clear: (): void => store.set(empty),
};
