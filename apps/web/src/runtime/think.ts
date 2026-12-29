import type { Okey101Action } from '@masa/game-okey-101';
import { botMove } from './bots';
import { isYuzbir } from './rules';
import type { Action, View } from './rules';

type Answer = { readonly id: number; readonly action: Okey101Action | null };
type Waiting = {
  readonly done: (action: Action | null) => void;
  /** Works the move out here after all. */
  readonly here: () => void;
};

let helper: Worker | null = null;
let failed = typeof Worker === 'undefined';
let last = 0;
const waiting = new Map<number, Waiting>();

function worker(): Worker {
  if (helper) return helper;
  helper = new Worker(new URL('./bot.worker.ts', import.meta.url), {
    type: 'module',
  });
  helper.addEventListener('message', ({ data }: MessageEvent<Answer>) => {
    waiting.get(data.id)?.done(data.action);
    waiting.delete(data.id);
  });
  helper.addEventListener('error', () => {
    // Without its file, for example, the bots think on the page like all others.
    failed = true;
    helper?.terminate();
    helper = null;
    const open = [...waiting.values()];
    waiting.clear();
    for (const { here } of open) here();
  });
  return helper;
}

/**
 * What a bot seat does. A rack of 22 tiles with both okeys can take longer than a frame, so 101 is
 * worked out in a worker. The other games answer at once.
 */
export function think(view: View, seat: number): Promise<Action | null> {
  const here = () => botMove(view, seat);
  if (failed || !isYuzbir(view) || view.table.phase === 'over')
    return Promise.resolve(here());
  return new Promise((done) => {
    const id = ++last;
    waiting.set(id, { done, here: () => done(here()) });
    try {
      worker().postMessage({ id, view });
    } catch {
      failed = true;
      waiting.delete(id);
      done(here());
    }
  });
}
