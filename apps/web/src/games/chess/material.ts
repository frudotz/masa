import { startPosition } from '@masa/game-chess';

const count = (board: string, kind: string) =>
  [...board].filter((piece) => piece === kind).length;

/**
 * What a side has lost against the start position, cheapest first. Officers beyond the
 * starting number were pawns once, so they are not counted as taken.
 */
export function lost(board: string, owner: 0 | 1): string[] {
  const [pawn, ...officers] = owner === 0 ? 'PNBRQ' : 'pnbrq';
  const missing = (kind: string) =>
    count(startPosition.board, kind) - count(board, kind);
  const promoted = officers.reduce(
    (sum, kind) => sum + Math.max(0, -missing(kind)),
    0,
  );
  return [pawn!, ...officers].flatMap((kind) =>
    Array<string>(
      Math.max(0, missing(kind) - (kind === pawn ? promoted : 0)),
    ).fill(kind),
  );
}

/** Whether a move takes something: the piece on its square, or a pawn in passing. */
export function takes(
  board: string,
  ep: number,
  from: number,
  to: number,
): boolean {
  return board[to] !== '.' || (to === ep && board[from]!.toLowerCase() === 'p');
}
