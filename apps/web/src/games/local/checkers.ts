import {
  checkers,
  legalActions,
  type CheckersAction,
  type CheckersState,
  type CheckersView,
} from '@masa/game-checkers';
import type { MatchFeed } from '../feed';
import { randomBelow } from '../random';
import { playLocally, type LocalOptions } from './local-match';
import { bestMove } from './search';

/** Men are worth more the further they are; a king is worth four men. */
function worth({ board, end }: CheckersView): number {
  if (end) return end.winner === null ? 0 : end.winner === 0 ? 1e4 : -1e4;
  let sum = 0;
  [...board].forEach((piece, square) => {
    const rank = square >> 3;
    if (piece === 'w') sum += 10 + rank * 0.3;
    else if (piece === 'b') sum -= 10 + (7 - rank) * 0.3;
    else if (piece === 'W') sum += 42;
    else if (piece === 'B') sum -= 42;
  });
  return sum;
}

function bot(view: CheckersView, player: string): CheckersAction | null {
  const seat = view.players.indexOf(player);
  // Level or behind, it takes a draw.
  if (view.offer !== -1 && view.offer !== seat) {
    const own = seat === 0 ? worth(view) : -worth(view);
    if (own <= 0) return { type: 'accept-draw' };
  }
  if (view.end || view.turn !== seat) return null;
  return bestMove(
    {
      moves: legalActions,
      after: (now: CheckersView, action: CheckersAction) =>
        checkers.reduceView(now, { seat: now.turn, action }, 0),
      worth,
      turn: (now) => now.turn,
    },
    view,
    () => randomBelow(1000) / 1000,
  );
}

export const start = (options: LocalOptions): MatchFeed =>
  playLocally(
    {
      module: checkers,
      init: () => null,
      facts: () => null,
      bot,
      due: (state: CheckersState) => (state.end ? [] : [state.turn]),
    },
    options,
  );
