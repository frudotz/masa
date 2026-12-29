import type { MessageKey } from '@masa/i18n';
import type { Component } from 'svelte';

/** What the runtime answers to an intent. The code is one of the rules or of the runtime. */
export type ActResult =
  { readonly ok: true } | { readonly ok: false; readonly code: string };

/** An accepted event as this viewer may see it. Revisions grow by one within a match. */
export interface TableEvent<Event> {
  readonly revision: number;
  readonly event: Event;
}

/** Everything a game table gets. See README.md in this folder. */
export interface TableProps<View, Intent, Event> {
  /** The projected view of this viewer, newest state. */
  readonly view: View;
  /** Own seat, or null for a spectator. */
  readonly seat: number | null;
  /** By seat, in the order of `players`. */
  readonly names: readonly string[];
  readonly act: (intent: Intent) => Promise<ActResult>;
  /** True while nothing may be sent: paused, reconnecting, another action on its way. */
  readonly busy: boolean;
  /** The last events, oldest first. The table animates those it has not shown yet. */
  readonly events: readonly TableEvent<Event>[];
  /** Every event since the match began, up to `view`, if the runtime keeps them. */
  readonly past?: readonly Event[] | undefined;
  /** Several people share this device: `seat` follows the turn, the board does not turn round. */
  readonly shared?: boolean;
  /** A table played on this device can open the next game for either seat. */
  readonly local?: boolean;
  /** Called when everything up to this revision is on the board. Bots wait for it. */
  readonly onshown?: (revision: number) => void;
}

/** The board after the match, without anything to press. */
export interface FinalProps<View> {
  readonly view: View;
  readonly seat: number | null;
  readonly names: readonly string[];
}

export interface Outcome {
  /** Seats that share the win; every seat for a draw, none without a result. */
  readonly winners: readonly number[];
  readonly draw: boolean;
  /** One sentence about how it ended. `{player}` and `{other}` are winner and loser. */
  readonly reason: MessageKey | null;
  readonly values?: Readonly<Record<string, string | number>>;
  /** Says more than "no result" or who won, for example that a match could not be checked. */
  readonly title?: MessageKey;
  /** The seat the sentence is about, as `{about}`. */
  readonly about?: number;
}

/* The shell handles all games alike and never looks inside a view. Each table is typed fully. */
/* eslint-disable @typescript-eslint/no-explicit-any */
export interface GameUi {
  readonly Table: Component<TableProps<any, any, any>>;
  readonly Final: Component<FinalProps<any>>;
  /** Rows of the score paper, if the game has more to say than who won. */
  readonly Standings?: Component<FinalProps<any>>;
  /** Null while the match runs. */
  readonly outcome: (view: any) => Outcome | null;
}
