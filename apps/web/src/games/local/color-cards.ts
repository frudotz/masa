import {
  cards,
  chooseAction,
  colorCards,
  needsShuffle,
  type CardAction,
  type CardState,
  type CardView,
} from '@masa/game-color-cards';
import type { MatchFeed } from '../feed';
import { randomBelow } from '../random';
import { playLocally, type LocalOptions } from './local-match';

function shuffled(): number[] {
  const order = cards.map(({ id }) => id);
  for (let i = order.length - 1; i > 0; i--) {
    const j = randomBelow(i + 1);
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return order;
}

/** One time in four a bot forgets to say that it has one card left, so there is somebody to catch. */
function bot(view: CardView): CardAction | null {
  const action = chooseAction(view);
  if (action?.type !== 'play' || !action.announce || randomBelow(4) > 0)
    return action;
  return { ...action, announce: false };
}

export const start = (options: LocalOptions): MatchFeed =>
  playLocally(
    {
      module: colorCards,
      init: shuffled,
      facts: (state: CardState, action: CardAction) =>
        needsShuffle(state, action) ? shuffled() : null,
      bot,
      due: ({ table }: CardState) => (table.end ? [] : [table.turn]),
      // Time for a person to catch somebody.
      pause: ({ table }: CardState) => (table.catchable === null ? null : 2400),
    },
    options,
  );
