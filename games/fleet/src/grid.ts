export const size = 8;
/** The lighthouse island in the middle: no vessel and no shot goes there. */
export const island: readonly number[] = [27, 28, 35, 36];
/** Every cell that can hold a vessel or take a shot, ascending. */
export const water: readonly number[] = Array.from(
  { length: size * size },
  (_, cell) => cell,
).filter((cell) => !island.includes(cell));

/** Column letter and row number, for example `C5`. */
export const cellName = (cell: number): string =>
  'ABCDEFGH'[cell % size]! + String(Math.floor(cell / size) + 1);

/** Cells that share a side with this one. */
export const neighbours: readonly (readonly number[])[] = Array.from(
  { length: size * size },
  (_, cell) => [
    ...(cell >= size ? [cell - size] : []),
    ...(cell % size > 0 ? [cell - 1] : []),
    ...(cell % size < size - 1 ? [cell + 1] : []),
    ...(cell < size * (size - 1) ? [cell + size] : []),
  ],
);

export type Vessel = {
  readonly name: string;
  /** Column and row steps from the top left corner of the shape. */
  readonly shape: readonly (readonly [number, number])[];
};
// prettier-ignore
export const vessels: readonly Vessel[] = [
  { name: 'raft', shape: [[0, 0], [1, 0]] },
  { name: 'tug', shape: [[0, 0], [0, 1], [1, 1]] },
  { name: 'barge', shape: [[0, 0], [1, 0], [0, 1], [1, 1]] },
  { name: 'trawler', shape: [[0, 0], [1, 0], [2, 0], [1, 1]] },
  { name: 'catamaran', shape: [[0, 0], [2, 0], [0, 1], [1, 1], [2, 1]] },
];

/** `at` is the top left cell of the box around the vessel after `turn` quarter turns clockwise. */
export type Placement = { readonly at: number; readonly turn: number };
/** One placement per vessel, in the order of `vessels`. */
export type Layout = readonly Placement[];

function turned(shape: Vessel['shape'], turn: number): Vessel['shape'] {
  let cells = shape;
  for (let step = 0; step < turn; step++)
    cells = cells.map(([x, y]) => [-y, x] as const);
  const left = Math.min(...cells.map(([x]) => x));
  const top = Math.min(...cells.map(([, y]) => y));
  return cells.map(([x, y]) => [x - left, y - top] as const);
}
const shapes = vessels.map(({ shape }) =>
  [0, 1, 2, 3].map((turn) => turned(shape, turn)),
);

/** The water cells a vessel covers. Parts on the island or outside the grid are left out. */
export function cellsOf(vessel: number, { at, turn }: Placement): number[] {
  return shapes[vessel]![turn]!.flatMap(([x, y]) => {
    const column = (at % size) + x;
    const cell = at + x + y * size;
    return column < size && water.includes(cell) ? [cell] : [];
  }).sort((a, b) => a - b);
}

/** Right form only: one placement per vessel. A layout of this form can still be illegal. */
export function isLayout(value: unknown): value is Layout {
  return (
    Array.isArray(value) &&
    value.length === vessels.length &&
    [...value].every(
      (item: unknown) =>
        typeof item === 'object' &&
        item !== null &&
        Object.getPrototypeOf(item) === Object.prototype &&
        Object.keys(item).length === 2 &&
        'at' in item &&
        Number.isInteger(item.at) &&
        Number(item.at) >= 0 &&
        Number(item.at) < size * size &&
        'turn' in item &&
        Number.isInteger(item.turn) &&
        Number(item.turn) >= 0 &&
        Number(item.turn) < 4,
    )
  );
}

/** Whether these cells can be added without overlapping or sharing a side with taken ones. */
export const isFree = (cells: readonly number[], taken: ReadonlySet<number>) =>
  !cells.some(
    (cell) =>
      taken.has(cell) || neighbours[cell]!.some((next) => taken.has(next)),
  );

/** Every vessel wholly on water, none overlapping or sharing a side. Corners may touch. */
export function isLegalLayout(layout: Layout): boolean {
  const taken = new Set<number>();
  return layout.every((placement, vessel) => {
    const cells = cellsOf(vessel, placement);
    const fits =
      cells.length === vessels[vessel]!.shape.length && isFree(cells, taken);
    cells.forEach((cell) => taken.add(cell));
    return fits;
  });
}

export type Claim = 'miss' | 'hit' | 'sunk';

/** The true answer to a shot, given the cells shot before it. */
export function trueClaim(
  layout: Layout,
  earlier: readonly number[],
  cell: number,
): Claim {
  const cells = layout
    .map((placement, vessel) => cellsOf(vessel, placement))
    .find((item) => item.includes(cell));
  if (!cells) return 'miss';
  return cells.every((item) => item === cell || earlier.includes(item))
    ? 'sunk'
    : 'hit';
}

/** All places a vessel has on an empty grid, without turns that cover the same cells. */
export const placements: readonly (readonly {
  readonly placement: Placement;
  readonly cells: readonly number[];
  /** The cells as text, to compare whole vessels. */
  readonly key: string;
}[])[] = vessels.map(({ shape }, vessel) => {
  const seen = new Set<string>();
  return [0, 1, 2, 3].flatMap((turn) =>
    Array.from({ length: size * size }, (_, at) => {
      const placement = { at, turn };
      const cells = cellsOf(vessel, placement);
      return { placement, cells, key: cells.join() };
    }).filter(({ cells, key }) => {
      if (cells.length !== shape.length || seen.has(key)) return false;
      seen.add(key);
      return true;
    }),
  );
});
