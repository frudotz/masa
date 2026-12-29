import { checkers, legalActions as jumps } from '@masa/game-checkers';
import type { CheckersAction, CheckersView } from '@masa/game-checkers';
import { chess, legalActions as moves } from '@masa/game-chess';
import type { ChessAction, ChessView } from '@masa/game-chess';
import { choose, random } from './rules';
import type { Action, View } from './rules';
import { bestMove } from './search';

/** Men are worth more the further they are; a king is worth four men. */
function checkersWorth({ board, end }: CheckersView): number {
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

function checkersBot(view: CheckersView, seat: number): CheckersAction | null {
  // Level or behind, it takes a draw.
  if (view.offer !== -1 && view.offer !== seat) {
    const own = seat === 0 ? checkersWorth(view) : -checkersWorth(view);
    if (own <= 0) return { type: 'accept-draw' };
  }
  if (view.end || view.turn !== seat) return null;
  return bestMove(
    {
      moves: jumps,
      after: (now: CheckersView, action: CheckersAction) =>
        checkers.reduceView(now, { seat: now.turn, action }, 0),
      worth: checkersWorth,
      turn: (now) => now.turn,
    },
    view,
    () => random(1000) / 1000,
  );
}

const pieceValue: Readonly<Record<string, number>> = {
  p: 100,
  n: 310,
  b: 325,
  r: 500,
  q: 900,
  k: 0,
};

/** Material, and a little for standing near the middle. */
function chessWorth({ board, end }: ChessView): number {
  if (end) return end.winner === null ? 0 : end.winner === 0 ? 1e5 : -1e5;
  let sum = 0;
  for (let square = 0; square < 64; square++) {
    const piece = board[square]!;
    if (piece === '.') continue;
    const middle =
      7 - Math.abs(3.5 - (square % 8)) - Math.abs(3.5 - (square >> 3));
    const points = pieceValue[piece.toLowerCase()]! + 6 * middle;
    sum += piece < 'a' ? points : -points;
  }
  return sum;
}

function chessBot(view: ChessView, seat: number): ChessAction | null {
  if (view.offer !== -1 && view.offer !== seat) {
    const own = seat === 0 ? chessWorth(view) : -chessWorth(view);
    if (own < -50) return { type: 'accept-draw' };
  }
  if (view.end || view.turn !== seat) return null;
  return bestMove(
    {
      moves: (now: ChessView) =>
        moves(now).filter(({ type }) => type === 'move'),
      after: (now, action: ChessAction) =>
        chess.reduceView(now, { seat: now.turn, action }, 0),
      worth: chessWorth,
      turn: (now) => now.turn,
    },
    view,
    () => random(1000),
  );
}

/** What a bot seat does. It sees exactly the projection that a player in its place would. */
export function botMove(view: View, seat: number): Action | null {
  if ('ep' in view) return chessBot(view, seat);
  if ('board' in view && 'offer' in view) return checkersBot(view, seat);
  const action = choose(view, seat);
  // Now and then a bot forgets to say that one card is left, so there is somebody to catch.
  if (
    action?.type === 'play' &&
    'announce' in action &&
    action.announce &&
    random(4) === 0
  )
    return { ...action, announce: false };
  return action;
}
