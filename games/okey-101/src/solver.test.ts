import * as fc from 'fast-check';
import { it, expect } from 'vitest';
import { solve, validMeld } from './index';

// Enumerate physical subsets, assigning every possible face to each wild.
// No shared shape catalogue, scoring or validity logic with the solver.
function brute(hand: number[], pair: boolean) {
  const full = (1 << hand.length) - 1;
  const weights = Array<number>(full + 1).fill(0);
  for (let mask = 1; mask <= full; mask++) {
    const faces = hand
      .filter((_, i) => mask & (1 << i))
      .map((t) => (t >= 104 ? 3 : t % 52 === 3 ? -1 : t % 52));
    if (pair ? faces.length !== 2 : faces.length < 3) continue;
    function assign(): number {
      const gap = faces.indexOf(-1);
      if (gap >= 0) {
        let best = 0;
        for (let f = 0; f < 52; f++) {
          faces[gap] = f;
          best = Math.max(best, assign());
        }
        faces[gap] = -1;
        return best;
      }
      if (pair) return Number(faces[0] === faces[1]);
      const sorted = [...faces].sort((a, b) => a - b);
      const first = sorted[0]!;
      const run = sorted.every(
        (v, i) =>
          v === first + i && Math.floor(v / 13) === Math.floor(first / 13),
      );
      const group =
        sorted.every((v) => v % 13 === first % 13) &&
        new Set(sorted).size === sorted.length;
      return run || group ? sorted.reduce((s, v) => s + (v % 13) + 1, 0) : 0;
    }
    weights[mask] = assign();
  }
  function pack(mask: number): number {
    let max = 0;
    for (let part = mask; part; part = (part - 1) & mask)
      if (weights[part])
        max = Math.max(max, weights[part]! + pack(mask ^ part));
    return max;
  }
  return pack(full);
}
it.each(['sets', 'pairs'] as const)(
  'matches exhaustive weighted partitions of small racks for %s',
  (mode) => {
    fc.assert(
      fc.property(
        fc.uniqueArray(
          fc.constantFrom(
            0,
            1,
            2,
            3,
            4,
            5,
            6,
            13,
            14,
            26,
            27,
            39,
            52,
            53,
            54,
            104,
            105,
          ),
          { minLength: 2, maxLength: 7 },
        ),
        (hand) => {
          const plan = solve(hand, 3, mode);
          expect(plan.melds.every((m) => validMeld(m, 3))).toBe(true);
          expect(
            [...plan.rest, ...plan.melds.flatMap((m) => m.tiles)].sort(),
          ).toEqual([...hand].sort());
          expect(mode === 'pairs' ? plan.melds.length : plan.score).toBe(
            brute(hand, mode === 'pairs'),
          );
        },
      ),
      { seed: 101, numRuns: 250 },
    );
  },
);
it('assigns both wilds, reserves the discard and honours a required physical copy', () => {
  expect(solve([3, 55, 12], 3, 'sets').score).toBe(39);
  const plan = solve([0, 52, 1, 2], 3, 'sets', true, 52);
  expect(plan.rest).toEqual([0]);
  expect(solve([0, 1, 2], 3, 'sets', true).melds).toEqual([]);
});
