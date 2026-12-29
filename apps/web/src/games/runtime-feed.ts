import type { Action, Runtime, Snapshot } from '../runtime';
import type { MatchFeed, MatchFrame } from './feed';
import type { TableEvent } from './types';

const keptEvents = 24;

/**
 * One match of a runtime as a table sees it. A runtime revision can carry two events, and several
 * revisions can arrive at once, so events are numbered anew here: one higher for each, and a jump
 * where the runtime jumped, which makes the table show the newest view at once.
 */
export function runtimeFeed(
  runtime: Pick<Runtime, 'getSnapshot' | 'subscribe' | 'act' | 'shown'>,
  { shared, match }: { readonly shared: boolean; readonly match?: string },
): MatchFeed {
  const listeners = new Set<(frame: MatchFrame) => void>();
  let frame: MatchFrame | null = null;
  let revision: number | null = null;
  let sequence = 0;
  let events: readonly TableEvent<unknown>[] = [];
  let lastSeat: number | null = null;
  let stopped = false;
  const current = () =>
    !stopped &&
    (match === undefined || runtime.getSnapshot().room?.match?.start === match);

  const take = (snapshot: Snapshot): void => {
    if (match !== undefined && snapshot.room?.match?.start !== match) return;
    if (snapshot.view === null) return;
    if (snapshot.seat !== null && snapshot.seat >= 0) lastSeat = snapshot.seat;
    if (revision === null) revision = snapshot.revision;
    else if (snapshot.revision > revision) {
      if (snapshot.revision !== revision + 1 && snapshot.events.length > 0)
        sequence++;
      for (const event of snapshot.events)
        events = [
          ...events.slice(1 - keptEvents),
          { revision: ++sequence, event },
        ];
      revision = snapshot.revision;
    }
    const { view, verdict } = snapshot;
    frame = {
      // A timed-out fleet opening is judged here; the table reads the verdict from the view.
      view:
        verdict && 'shots' in view && !view.verdict
          ? { ...view, verdict }
          : view,
      // Between two people on one device the board stays as the last one left it.
      seat: snapshot.seat ?? (shared ? lastSeat : null),
      events,
      past: snapshot.past,
      busy: snapshot.busy,
    };
    for (const listener of listeners) listener(frame);
  };
  const unsubscribe = runtime.subscribe(take);

  return {
    subscribe(listener) {
      listeners.add(listener);
      if (frame) listener(frame);
      return () => listeners.delete(listener);
    },
    async act(intent) {
      if (!current()) return { ok: false, code: 'match-ended' };
      const answer = await runtime.act(intent as Action);
      return answer === 'accepted' ? { ok: true } : { ok: false, code: answer };
    },
    shown(at) {
      if (current() && at >= sequence && revision !== null)
        runtime.shown(revision);
    },
    stop() {
      stopped = true;
      unsubscribe();
      listeners.clear();
    },
  };
}
