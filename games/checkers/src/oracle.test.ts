import * as fc from 'fast-check';
import { expect, it } from 'vitest';
import { legalPaths } from './moves';
import type { Path, Seat } from './moves';

// A deliberately slow second implementation: it works on (file, rank) pairs, tries all 64
// destinations for every jump and lists every partial chain before picking the longest ones.
type Piece = { white: boolean; king: boolean };
type Grid = Map<string, Piece>;
const at = (file: number, rank: number) => `${file},${rank}`;
const index = (file: number, rank: number) => rank * 8 + file;
const cells = Array.from({ length: 64 }, (_, i) => [i % 8, Math.floor(i / 8)]);

/** The unit vector of a straight line, or null. */
function heading(fx: number, fy: number, tx: number, ty: number) {
  if ((fx === tx) === (fy === ty)) return null;
  return [Math.sign(tx - fx), Math.sign(ty - fy)] as const;
}

function between(fx: number, fy: number, tx: number, ty: number) {
  const [dx, dy] = heading(fx, fy, tx, ty)!;
  const found: string[] = [];
  for (let x = fx + dx, y = fy + dy; x !== tx || y !== ty; x += dx, y += dy)
    found.push(at(x, y));
  return found;
}

function forbidden(piece: Piece, dy: number) {
  return !piece.king && dy === (piece.white ? -1 : 1);
}

function chains(
  grid: Grid,
  piece: Piece,
  fx: number,
  fy: number,
  route: number[],
  last: readonly [number, number] | null,
): { route: number[]; taken: number }[] {
  const results = [{ route, taken: route.length - 1 }];
  for (const [tx, ty] of cells as [number, number][]) {
    const way = heading(fx, fy, tx, ty);
    if (!way || grid.has(at(tx, ty)) || forbidden(piece, way[1])) continue;
    if (last && way[0] === -last[0] && way[1] === -last[1]) continue;
    const gap = between(fx, fy, tx, ty);
    const occupied = gap.filter((key) => grid.has(key));
    if (occupied.length !== 1) continue;
    if (grid.get(occupied[0]!)!.white === piece.white) continue;
    if (!piece.king && gap.length !== 1) continue;
    const rest = new Map(grid);
    rest.delete(occupied[0]!);
    results.push(
      ...chains(rest, piece, tx, ty, [...route, index(tx, ty)], way),
    );
  }
  return results;
}

function slowPaths(board: string, turn: Seat): Path[] {
  const grid: Grid = new Map();
  cells.forEach(([x, y], i) => {
    const letter = board[i]!;
    if (letter !== '.')
      grid.set(at(x!, y!), {
        white: letter.toLowerCase() === 'w',
        king: letter !== letter.toLowerCase(),
      });
  });
  const mine = cells.filter(
    ([x, y]) => grid.get(at(x!, y!))?.white === (turn === 0),
  ) as [number, number][];
  const captures = mine.flatMap(([x, y]) => {
    const piece = grid.get(at(x, y))!;
    const lifted = new Map(grid);
    lifted.delete(at(x, y));
    return chains(lifted, piece, x, y, [index(x, y)], null);
  });
  const most = captures.reduce((max, item) => Math.max(max, item.taken), 0);
  if (most > 0)
    return captures
      .filter((item) => item.taken === most)
      .map((item) => item.route);
  return mine.flatMap(([x, y]) => {
    const piece = grid.get(at(x, y))!;
    return (cells as [number, number][]).flatMap(([tx, ty]) => {
      const way = heading(x, y, tx, ty);
      if (!way || forbidden(piece, way[1])) return [];
      const gap = [...between(x, y, tx, ty), at(tx, ty)];
      if (gap.some((key) => grid.has(key))) return [];
      if (!piece.king && gap.length !== 1) return [];
      return [[index(x, y), index(tx, ty)]];
    });
  });
}

const square = fc.oneof(
  { weight: 5, arbitrary: fc.constant('.') },
  { weight: 2, arbitrary: fc.constantFrom('w', 'b') },
  { weight: 1, arbitrary: fc.constantFrom('W', 'B') },
);

it('matches a brute-force search on random positions', async () => {
  let capturing = 0;
  let long = 0;
  await fc.assert(
    fc.property(
      fc.array(square, { minLength: 64, maxLength: 64 }),
      fc.constantFrom<Seat>(0, 1),
      (letters, turn) => {
        const board = letters.join('');
        const fast = legalPaths(board, turn);
        const slow = slowPaths(board, turn);
        if (fast.some((path) => path.length > 2)) long++;
        if (slow.some((path) => path.length > 2)) capturing++;
        expect(fast.map(String).sort()).toEqual(slow.map(String).sort());
      },
    ),
    { numRuns: 1000, seed: 20261228 },
  );
  // The sample must actually exercise chains, or the comparison proves little.
  expect(capturing).toBe(long);
  expect(long).toBeGreaterThan(200);
});
