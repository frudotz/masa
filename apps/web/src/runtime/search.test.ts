import { describe, expect, it } from 'vitest';
import { bestMove } from './search';
import type { SearchRules } from './search';

/** A two-ply tree: every root move, and what each answer to it leaves seat 0 with. */
type Tree = readonly (readonly number[])[];
type Node = { readonly path: readonly number[] };

const rules = (tree: Tree, seat: 0 | 1): SearchRules<Node, number> => ({
  moves: ({ path }) =>
    path.length === 0
      ? tree.map((_, i) => i)
      : path.length === 1
        ? tree[path[0]!]!.map((_, i) => i)
        : [],
  after: ({ path }, move) => ({ path: [...path, move] }),
  worth: ({ path }) => tree[path[0]!]![path[1]!]!,
  turn: ({ path }) => (path.length % 2 === 0 ? seat : 1 - seat),
});

function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

describe('two-ply search', () => {
  it('never lets the tie noise lift a half-searched move over the best', () => {
    // The first answer to the second move ties the first move; the second one is a disaster.
    const noise = [0.5, 0.9];
    const move = bestMove(
      rules([[10], [10, -100]], 0),
      { path: [] },
      () => noise.shift()!,
    );
    expect(move).toBe(0);
  });

  it.each([0, 1] as const)(
    'picks a move whose worst answer is best for seat %i',
    (seat) => {
      const random = seeded(7 + seat);
      const sign = seat === 0 ? 1 : -1;
      for (let round = 0; round < 500; round++) {
        const tree = Array.from({ length: 2 + (round % 6) }, () =>
          Array.from(
            { length: 1 + Math.floor(random() * 5) },
            // Few different values, so ties are common, as they are with material.
            () => Math.floor(random() * 4),
          ),
        );
        const worst = tree.map((answers) =>
          Math.min(...answers.map((worth) => sign * worth)),
        );
        const move = bestMove(rules(tree, seat), { path: [] }, random)!;
        expect(worst[move]).toBe(Math.max(...worst));
      }
    },
  );
});
