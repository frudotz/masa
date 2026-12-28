type Point = readonly [x: number, y: number];

export type Cell = {
  readonly name: string;
  /** Junctions hold any number of pawns, pockets one safe pawn, open cells one unsafe pawn. */
  readonly kind: 'junction' | 'pocket' | 'open';
  /** Cells one step ahead. Two entries mean a fork; the finish has none. */
  readonly next: readonly number[];
  /** Junction where this cell's street begins; a junction names itself. */
  readonly base: number;
  /** Position on a 17 by 9 drawing grid. Neighbours touch, also diagonally. */
  readonly at: Point;
};

const junctions: readonly (readonly [string, Point])[] = [
  ['S', [0, 4]],
  ['J1', [4, 0]],
  ['J2', [4, 8]],
  ['X', [8, 4]],
  ['J3', [12, 0]],
  ['J4', [12, 8]],
  ['F', [16, 4]],
];

type Street = {
  readonly name: string;
  readonly from: string;
  readonly to: string;
  /** One-based index of the pocket, or 0. */
  readonly pocket: number;
  readonly path: readonly Point[];
};

// prettier-ignore
const streets: readonly Street[] = [
  { name: 'A', from: 'S', to: 'J1', pocket: 0, path: [[0, 3], [1, 2], [2, 1], [3, 0]] },
  { name: 'B', from: 'S', to: 'J2', pocket: 3, path: [[0, 5], [0, 6], [1, 7], [2, 8], [3, 8]] },
  { name: 'C', from: 'J1', to: 'X', pocket: 0, path: [[4, 1], [5, 2], [6, 3], [7, 4]] },
  { name: 'D', from: 'J2', to: 'X', pocket: 0, path: [[5, 7], [6, 6], [7, 5]] },
  { name: 'E', from: 'J1', to: 'J3', pocket: 4, path: [[5, 0], [6, 0], [7, 0], [8, 0], [9, 0], [10, 0], [11, 0]] },
  { name: 'G', from: 'J2', to: 'J4', pocket: 4, path: [[5, 8], [6, 8], [7, 8], [8, 8], [9, 8], [10, 8], [11, 8]] },
  { name: 'H', from: 'X', to: 'J3', pocket: 0, path: [[9, 3], [10, 2], [11, 1]] },
  { name: 'K', from: 'X', to: 'J4', pocket: 0, path: [[9, 4], [10, 5], [11, 6], [12, 7]] },
  { name: 'L', from: 'J3', to: 'F', pocket: 3, path: [[13, 0], [14, 0], [15, 1], [16, 2], [16, 3]] },
  { name: 'M', from: 'J4', to: 'F', pocket: 0, path: [[13, 8], [14, 7], [15, 6], [16, 5]] },
];

function build(): readonly Cell[] {
  const junction = (name: string) =>
    junctions.findIndex(([item]) => item === name);
  const cells = junctions.map(([name, at], base) => ({
    name,
    kind: 'junction' as Cell['kind'],
    next: [] as number[],
    base,
    at,
  }));
  for (const { name, from, to, pocket, path } of streets) {
    const base = junction(from);
    let previous = base;
    path.forEach((at, index) => {
      const id = cells.length;
      const kind = index + 1 === pocket ? 'pocket' : 'open';
      cells.push({ name: `${name}${index + 1}`, kind, next: [], base, at });
      cells[previous]!.next.push(id);
      previous = id;
    });
    cells[previous]!.next.push(junction(to));
  }
  return cells;
}

/** The whole board as data. A cell's id is its index. Every seat uses the same start and finish. */
export const cells: readonly Cell[] = build();
export const start = 0;
export const finish = 6;
export const edges: readonly (readonly [from: number, to: number])[] =
  cells.flatMap(({ next }, from) => next.map((to) => [from, to] as const));
export const safeCells: readonly number[] = cells.flatMap(({ kind }, id) =>
  kind === 'open' ? [] : [id],
);

/** Cells exactly `steps` ahead by any road. Empty when that would pass the finish. */
function ahead(from: number, steps: number): readonly number[] {
  let reached = [from];
  for (let step = 0; step < steps; step++)
    reached = [...new Set(reached.flatMap((id) => cells[id]!.next))];
  return reached.sort((a, b) => a - b);
}

const targets = cells.map((_, from) =>
  Array.from({ length: 7 }, (_, die) => ahead(from, die)),
);

/** Cells a pawn on `from` can reach with `die`, before looking at other pawns. */
export function reach(from: number, die: number): readonly number[] {
  return targets[from]![die]!;
}

function shortest(from: number): number {
  let steps = 0;
  while (!ahead(from, steps).includes(finish)) steps++;
  return steps;
}

/** Steps to the finish by the shortest road, for every cell. */
export const distance: readonly number[] = cells.map((_, id) => shortest(id));
