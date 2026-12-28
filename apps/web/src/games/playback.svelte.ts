import { untrack } from 'svelte';
import { get } from 'svelte/store';
import { preferences } from '../lib/preferences/preferences';
import type { TableEvent } from './types';

/** Waits so that people can follow a move; almost nothing when motion is reduced. */
export const pause = (ms: number): Promise<void> =>
  new Promise((done) =>
    setTimeout(done, get(preferences).reducedMotion ? Math.min(ms, 20) : ms),
  );

interface Script<View, Event> {
  /** The game's own `reduceView`. */
  readonly reduce: (view: View, event: Event) => View;
  /** Shows one event. `after` is the view it leads to. */
  readonly animate: (step: {
    readonly event: Event;
    readonly before: View;
    readonly after: View;
  }) => Promise<void>;
  /** The board has to be drawn from this view without a transition. */
  readonly reset?: (view: View) => void;
  readonly onshown?: ((revision: number) => void) | undefined;
}

/**
 * Shows events one after the other, however fast they arrive. `shown` is the view on the board now;
 * it ends on the runtime's own view. A gap in the revisions or a long queue jumps straight there.
 */
export class Playback<View, Event> {
  shown: View = $state.raw()!;
  moving = $state(false);
  #revision: number;
  #queue: TableEvent<Event>[] = [];
  #latest: View;
  #script: Script<View, Event>;

  constructor(
    view: View,
    events: readonly TableEvent<Event>[],
    script: Script<View, Event>,
  ) {
    this.shown = this.#latest = view;
    this.#revision = events.at(-1)?.revision ?? 0;
    this.#script = script;
    script.onshown?.(this.#revision);
  }

  /** Call from an effect with the newest props. */
  sync(view: View, events: readonly TableEvent<Event>[]): void {
    untrack(() => {
      this.#latest = view;
      const known = this.#queue.at(-1)?.revision ?? this.#revision;
      const fresh = events.filter(({ revision }) => revision > known);
      if (fresh.length === 0) {
        if (!this.moving) this.#settle();
        return;
      }
      if (fresh[0]!.revision !== known + 1 || fresh.length > 8) {
        this.#queue = [];
        this.#revision = fresh.at(-1)!.revision;
        if (!this.moving) this.#settle();
        return;
      }
      this.#queue.push(...fresh);
      if (!this.moving) void this.#run();
    });
  }

  async #run(): Promise<void> {
    this.moving = true;
    for (let next = this.#queue[0]; next; next = this.#queue[0]) {
      const before = this.shown;
      const after = this.#script.reduce(before, next.event);
      await this.#script.animate({ event: next.event, before, after });
      this.shown = after;
      if (this.#queue[0] !== next) break; // a jump replaced the queue
      this.#queue.shift();
      this.#revision = next.revision;
    }
    this.moving = false;
    this.#settle();
  }

  #settle(): void {
    if (this.shown !== this.#latest) {
      const same = JSON.stringify(this.shown) === JSON.stringify(this.#latest);
      this.shown = this.#latest;
      if (!same) this.#script.reset?.(this.#latest);
    }
    this.#script.onshown?.(this.#revision);
  }
}
