export type Point = readonly [x: number, y: number];

/** What one player owns on the board. Corners follow each other clockwise. */
export type Corner = {
  /** Index in `track` of the cell where pawns enter from the yard. */
  readonly start: number;
  readonly yard: readonly Point[];
  /** From the edge towards the centre. */
  readonly home: readonly Point[];
};

export const trackLength = 40;
/** Pawns per player, home cells and yard places. */
export const pawnCount = 4;
/** Progress of the last home cell. See `Match.pawns` for the scale. */
export const lastHome = trackLength + pawnCount;

/** A quarter turn clockwise on the 11 by 11 grid; x grows to the right, y down. */
const turn = ([x, y]: Point): Point => [10 - y, x];

function quarters(points: readonly Point[]): Point[][] {
  const result = [[...points]];
  while (result.length < 4) result.push(result.at(-1)!.map(turn));
  return result;
}

// Everything is drawn once for the first corner, top left, and turned for the others.
// prettier-ignore
const side = quarters([
  [0, 4], [1, 4], [2, 4], [3, 4], [4, 4], [4, 3], [4, 2], [4, 1], [4, 0], [5, 0],
]);
// prettier-ignore
const yards = quarters([[0, 0], [1, 0], [0, 1], [1, 1]]);
// prettier-ignore
const homes = quarters([[1, 5], [2, 5], [3, 5], [4, 5]]);

/** The shared track, clockwise. The cell after the last one is the first. */
export const track: readonly Point[] = side.flat();
export const corners: readonly Corner[] = yards.map((yard, index) => ({
  start: index * 10,
  yard,
  home: homes[index]!,
}));

/** The corner of each seat. Two players sit opposite each other. */
export function cornerOf(seat: number, seats: number): number {
  return seats === 2 ? seat * 2 : seat;
}

/** Index in `track` for a pawn with this progress, or null in the yard and at home. */
export function trackIndex(corner: number, progress: number): number | null {
  if (progress < 1 || progress > trackLength) return null;
  return (corners[corner]!.start + progress - 1) % trackLength;
}

/** Where to draw a pawn. `place` is its index among the pawns of its seat, used in the yard. */
export function pointOf(
  corner: number,
  progress: number,
  place: number,
): Point {
  const index = trackIndex(corner, progress);
  if (index !== null) return track[index]!;
  const { yard, home } = corners[corner]!;
  return progress === 0 ? yard[place]! : home[progress - trackLength - 1]!;
}
