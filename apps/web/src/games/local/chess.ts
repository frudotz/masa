import {
  chess,
  legalActions,
  type ChessAction,
  type ChessState,
  type ChessView,
} from '@masa/game-chess';
import type { MatchFeed } from '../feed';
import { randomBelow } from '../random';
import { playLocally, type LocalOptions } from './local-match';
import { bestMove } from './search';

const value: Readonly<Record<string, number>> = {
  p: 100,
  n: 310,
  b: 325,
  r: 500,
  q: 900,
  k: 0,
};

/** Material, and a little for standing near the middle. */
function worth({ board, end }: ChessView): number {
  if (end) return end.winner === null ? 0 : end.winner === 0 ? 1e5 : -1e5;
  let sum = 0;
  for (let square = 0; square < 64; square++) {
    const piece = board[square]!;
    if (piece === '.') continue;
    const middle =
      7 - Math.abs(3.5 - (square % 8)) - Math.abs(3.5 - (square >> 3));
    const points = value[piece.toLowerCase()]! + 6 * middle;
    sum += piece < 'a' ? points : -points;
  }
  return sum;
}

function bot(view: ChessView, player: string): ChessAction | null {
  const seat = view.players.indexOf(player);
  if (view.offer !== -1 && view.offer !== seat) {
    const own = seat === 0 ? worth(view) : -worth(view);
    if (own < -50) return { type: 'accept-draw' };
  }
  if (view.end || view.turn !== seat) return null;
  return bestMove(
    {
      moves: (now: ChessView) =>
        legalActions(now).filter(({ type }) => type === 'move'),
      after: (now, action: ChessAction) =>
        chess.reduceView(now, { seat: now.turn, action }, 0),
      worth,
      turn: (now) => now.turn,
    },
    view,
    () => randomBelow(1000),
  );
}

export const start = (options: LocalOptions): MatchFeed =>
  playLocally(
    {
      module: chess,
      init: () => null,
      facts: () => null,
      bot,
      due: (state: ChessState) => (state.end ? [] : [state.turn]),
    },
    options,
  );
