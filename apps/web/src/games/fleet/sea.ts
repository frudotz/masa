import {
  cellsOf,
  size,
  vessels,
  type Layout,
  type Shot,
} from '@masa/game-fleet';
import type { Hull } from '../../art/notebook';

/** The ships of a layout, ready to draw. */
export const hullsOf = (layout: Layout): Hull[] =>
  layout.map(({ at, direction }, vessel) => ({
    at,
    direction,
    length: vessels[vessel]!.length,
  }));

/**
 * The ships that went down according to the answers. Ships never lie side by side, so the hits in a
 * straight line through the last one are the whole ship.
 */
export function sunkHulls(shots: readonly Shot[]): Hull[] {
  const hits = new Set(
    shots.flatMap(({ cell, claim }) =>
      claim === 'hit' || claim === 'sunk' ? cell : [],
    ),
  );
  const run = (from: number, step: number): number[] => {
    const cells = [];
    for (
      let cell = from;
      hits.has(cell) &&
      (Math.abs(step) > 1 ||
        Math.floor(cell / size) === Math.floor(from / size));
      cell += step
    )
      cells.push(cell);
    return cells;
  };
  return shots.flatMap(({ cell, claim }) => {
    if (claim !== 'sunk') return [];
    const across = [...run(cell, -1), ...run(cell, 1).slice(1)];
    const down = [...run(cell, -size), ...run(cell, size).slice(1)];
    const direction = across.length >= down.length ? 'across' : 'down';
    const cells = direction === 'across' ? across : down;
    return { at: Math.min(...cells), direction, length: cells.length } as const;
  });
}

/** One ship moved so that its cell `at` stays as near as the grid allows. */
export function put(
  layout: Layout,
  vessel: number,
  column: number,
  row: number,
  direction = layout[vessel]!.direction,
): Layout {
  const { length } = vessels[vessel]!;
  const across = direction === 'across';
  const inside = (value: number, room: number) =>
    Math.min(Math.max(value, 0), room);
  const at =
    inside(row, size - (across ? 1 : length)) * size +
    inside(column, size - (across ? length : 1));
  return layout.map((item, i) => (i === vessel ? { at, direction } : item));
}

export const covers = (layout: Layout, vessel: number, cell: number) =>
  cellsOf(vessel, layout[vessel]!).includes(cell);
