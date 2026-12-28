/* What an 8 by 8 board needs to know, whatever stands on it. Square 0 is a1, 63 is h8. */

export interface Piece {
  readonly id: number;
  readonly square: number;
  /** The letter the rules use for it. */
  readonly kind: string;
}

export interface SquareTarget {
  readonly square: number;
  readonly label: string;
  readonly capture: boolean;
}

export const squareName = (square: number): string =>
  'abcdefgh'[square % 8]! + String(Math.floor(square / 8) + 1);

/** Top left corner of a square in units; `flip` seats the second player at the bottom. */
export function squarePoint(
  square: number,
  flip: boolean,
): { x: number; y: number } {
  const file = square % 8;
  const rank = Math.floor(square / 8);
  return {
    x: (flip ? 7 - file : file) * 100,
    y: (flip ? rank : 7 - rank) * 100,
  };
}

let lastId = 0;

/**
 * The pieces of a new position, keeping who is who: `moves` lists `[from, to]` pairs, everything
 * else stays where it was. Without a previous position every piece is new.
 */
export function piecesOf(
  board: string,
  previous: readonly Piece[] = [],
  moves: readonly (readonly [number, number])[] = [],
): Piece[] {
  const at = new Map(previous.map((piece) => [piece.square, piece.id]));
  return [...board].flatMap((kind, square) => {
    if (kind === '.') return [];
    const from = moves.find(([, to]) => to === square)?.[0] ?? square;
    return { id: at.get(from) ?? ++lastId, square, kind };
  });
}

/** Rows from the far side to the near one, so that nearer pieces overlap farther ones. */
export function inDrawingOrder(
  pieces: readonly Piece[],
  flip: boolean,
  moving: number | null,
): Piece[] {
  return [...pieces].sort(
    (a, b) =>
      Number(a.id === moving) - Number(b.id === moving) ||
      squarePoint(a.square, flip).y - squarePoint(b.square, flip).y ||
      squarePoint(a.square, flip).x - squarePoint(b.square, flip).x,
  );
}
