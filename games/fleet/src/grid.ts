export const size = 10;
/** Every cell of a sea, ascending: 0 is A1, 9 is J1, 99 is J10. */
export const water: readonly number[] = Array.from(
  { length: size * size },
  (_, cell) => cell,
);

/** Column letter and row number, for example `C5`. */
export const cellName = (cell: number): string =>
  'ABCDEFGHIJ'[cell % size]! + String(Math.floor(cell / size) + 1);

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

export type Vessel = { readonly name: string; readonly length: number };
/** The corvette and the minelayer have the same length, so nobody can tell them apart at sea. */
export const vessels: readonly Vessel[] = [
  { name: 'flagship', length: 5 },
  { name: 'frigate', length: 4 },
  { name: 'corvette', length: 3 },
  { name: 'minelayer', length: 3 },
  { name: 'cutter', length: 2 },
];

export type Direction = 'across' | 'down';
/** The left or top cell of a vessel, and where the others follow. */
export type Placement = { readonly at: number; readonly direction: Direction };
/** One placement per vessel, in the order of `vessels`. */
export type Layout = readonly Placement[];

function line(length: number, at: number, step: number, room: number) {
  return Array.from(
    { length: Math.min(length, room) },
    (_, index) => at + index * step,
  );
}
const covered = vessels.map(({ length }) => ({
  across: water.map((at) => line(length, at, 1, size - (at % size))),
  down: water.map((at) => line(length, at, size, size - Math.floor(at / size))),
}));

/** The cells a vessel covers, ascending. Parts outside the grid are left out. */
export const cellsOf = (
  vessel: number,
  { at, direction }: Placement,
): readonly number[] => covered[vessel]![direction][at]!;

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
        'direction' in item &&
        (item.direction === 'across' || item.direction === 'down'),
    )
  );
}

/** Whether these cells can be added without overlapping or sharing a side with taken ones. */
export const isFree = (cells: readonly number[], taken: ReadonlySet<number>) =>
  !cells.some(
    (cell) =>
      taken.has(cell) || neighbours[cell]!.some((next) => taken.has(next)),
  );

/** Every vessel wholly on the grid, none overlapping or sharing a side. Corners may touch. */
export function isLegalLayout(layout: Layout): boolean {
  const taken = new Set<number>();
  return layout.every((placement, vessel) => {
    const cells = cellsOf(vessel, placement);
    const fits =
      cells.length === vessels[vessel]!.length && isFree(cells, taken);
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

/** All places a vessel has on an empty grid. */
export const placements: readonly (readonly {
  readonly placement: Placement;
  readonly cells: readonly number[];
  /** The cells as text, to compare whole vessels. */
  readonly key: string;
}[])[] = vessels.map(({ length }, vessel) =>
  (['across', 'down'] as const).flatMap((direction) =>
    water
      .map((at) => {
        const placement = { at, direction };
        const cells = cellsOf(vessel, placement);
        return { placement, cells, key: cells.join() };
      })
      .filter(({ cells }) => cells.length === length),
  ),
);
