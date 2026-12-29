// An oracle written apart from sets.ts: it tries every partition of a small hand
// and every face a wild could be.
import * as fc from 'fast-check';
import { expect, it } from 'vitest';
import {
  bestPairs,
  bestSets,
  isPair,
  isSet,
  isWinningLayout,
  solvePairs,
  solveSets,
} from './index';

const colourOf = (face: number) => Math.floor(face / 13);
const numberOf = (face: number) => (face % 13) + 1;

function naturalSet(faces: number[]): boolean {
  if (faces.length < 3) return false;
  const numbers = faces.map(numberOf);
  const coloursUsed = new Set(faces.map(colourOf));
  if (new Set(numbers).size === 1) return coloursUsed.size === faces.length;
  if (coloursUsed.size !== 1) return false;
  const consecutive = (list: number[]) =>
    [...list]
      .sort((a, b) => a - b)
      .every((n, i, all) => i === 0 || n === all[i - 1]! + 1);
  const low = consecutive(numbers);
  // The 1 counted as fourteen, only after a 13.
  const high =
    numbers.filter((n) => n === 1).length === 1 &&
    consecutive(numbers.map((n) => (n === 1 ? 14 : n)));
  return low || high;
}

const playing = (tile: number, okey: number) =>
  tile >= 104 ? okey : tile % 52 === okey ? null : tile % 52;

/** Many partitions share a block, so each answer is worked out once. */
const known = new Map<string, boolean>();
function bruteSet(block: number[], okey: number): boolean {
  const key = `${okey}:${block.join()}`;
  const answer = known.get(key) ?? tryFaces(block, okey);
  known.set(key, answer);
  return answer;
}

function tryFaces(block: number[], okey: number): boolean {
  const faces = block.map((tile) => playing(tile, okey));
  const fill = (at: number): boolean => {
    if (at === faces.length) return naturalSet(faces as number[]);
    if (faces[at] !== null) return fill(at + 1);
    for (let face = 0; face < 52; face++) {
      faces[at] = face;
      const found = fill(at + 1);
      faces[at] = null;
      if (found) return true;
    }
    return false;
  };
  return block.length >= 3 && faces.some((f) => f !== null) && fill(0);
}

function partitions(hand: number[], blocks: number[][] = []): number[][][] {
  if (!hand.length) return [blocks.map((block) => [...block])];
  const [tile, ...rest] = hand;
  const out = partitions(rest, [...blocks, [tile!]]);
  blocks.forEach((block, i) =>
    out.push(...partitions(rest, blocks.with(i, [...block, tile!]))),
  );
  return out;
}

function brutePairs(hand: number[], okey: number): boolean {
  if (!hand.length) return true;
  const [first, ...rest] = hand;
  const a = playing(first!, okey);
  return rest.some((other, i) => {
    const b = playing(other, okey);
    return (
      (a === null || b === null || a === b) &&
      brutePairs(rest.toSpliced(i, 1), okey)
    );
  });
}

// A narrow universe so that winning hands are common.
const pool = [0, 13, 26, 39].flatMap((base) =>
  [1, 2, 3, 11, 12, 13].flatMap((n) => [base + n - 1, base + n - 1 + 52]),
);
const hands = (size: number, from = pool) =>
  fc.record({
    okey: fc.constantFrom(0, 1, 12, 14),
    hand: fc.shuffledSubarray([...from, 104, 105], {
      minLength: size,
      maxLength: size,
    }),
    extra: fc.boolean(),
  });
const twoColours = pool.filter((tile) => tile % 52 < 26);

// Random hands of this size seldom win, so also start from whole sets.
const blocks = [
  [0, 1, 2],
  [10, 11, 12],
  [11, 12, 0],
  [13, 14, 15],
  [23, 24, 25, 13],
  [0, 13, 26],
  [12, 25, 38, 51],
];
const built = (size: number) =>
  fc
    .record({
      okey: fc.constantFrom(0, 1, 12, 14),
      sets: fc.array(fc.constantFrom(...blocks), {
        minLength: 1,
        maxLength: 2,
      }),
      swaps: fc.array(fc.tuple(fc.nat(size - 1), fc.constantFrom(...pool)), {
        maxLength: 2,
      }),
      extra: fc.boolean(),
    })
    .map(({ okey, sets, swaps, extra }) => {
      const hand = sets.flat().map((face, i) => face + 52 * (i % 2));
      for (const [at, tile] of swaps) hand[at] = tile;
      return { okey, hand: [...new Set(hand)], extra };
    })
    .filter(({ hand }) => hand.length === size);

const mixed = (size: number) =>
  size > 5
    ? fc.oneof(hands(size, twoColours), built(size))
    : hands(size, twoColours);

it.each([3, 4, 6, 7, 8])(
  'agrees with brute force on every %i-tile hand it is given',
  (size) => {
    let found = 0;
    fc.assert(
      fc.property(mixed(size), ({ okey, hand, extra }) => {
        // Half of the hands hold a wild.
        if (extra && !hand.includes(okey)) hand[0] = okey;
        const layout = solveSets(hand, okey);
        const expected = partitions(hand).some((blocks) =>
          blocks.every((block) => bruteSet(block, okey)),
        );
        expect(layout !== null).toBe(expected);
        if (!layout) return;
        found++;
        expect(layout.flat().sort()).toEqual([...hand].sort());
        expect(layout.every((set) => bruteSet(set, okey))).toBe(true);
      }),
      { numRuns: size > 6 ? 300 : 1000, seed: 100 + size },
    );
    expect(found).toBeGreaterThan(0);
  },
);

it('validates one set as brute force does', () => {
  let found = 0;
  fc.assert(
    fc.property(
      fc.integer({ min: 3, max: 6 }).chain((size) => hands(size, twoColours)),
      ({ okey, hand, extra }) => {
        if (extra && !hand.includes(okey)) hand[0] = okey;
        const expected = bruteSet(hand, okey);
        if (expected) found++;
        expect(isSet(hand, okey)).toBe(expected);
      },
    ),
    { numRuns: 5000, seed: 77 },
  );
  expect(found).toBeGreaterThan(100);
});

it('agrees with brute force on seven pairs', () => {
  let found = 0;
  const faces = fc.array(fc.integer({ min: 0, max: 11 }), {
    minLength: 7,
    maxLength: 7,
  });
  fc.assert(
    fc.property(
      faces,
      fc.array(fc.tuple(fc.nat(13), fc.nat(105)), { maxLength: 2 }),
      fc.constantFrom(0, 3, 20),
      (chosen, swaps, okey) => {
        const hand = chosen.flatMap((face) => [face, face + 52]);
        for (const [at, tile] of swaps) hand[at] = tile;
        if (new Set(hand).size !== 14) return;
        const layout = solvePairs(hand, okey);
        expect(layout !== null).toBe(brutePairs(hand, okey));
        if (!layout) return;
        found++;
        expect(isWinningLayout(layout, okey)).toBe('pairs');
        expect(layout.flat().sort()).toEqual([...hand].sort());
      },
    ),
    { numRuns: 1000, seed: 7 },
  );
  expect(found).toBeGreaterThan(40);
});

it('sorts a rack into as many set tiles as brute force finds', () => {
  const okey = 3;
  // Few faces, so that sets are frequent. Wild tiles and false jokers included.
  const pool = [0, 1, 2, 3, 4, 5, 13, 14, 26, 27, 40, 52, 53, 55, 65, 104];
  fc.assert(
    fc.property(
      fc.uniqueArray(fc.constantFrom(...pool), { minLength: 3, maxLength: 7 }),
      (hand) => {
        const { sets, rest } = bestSets(hand, okey);
        expect(sets.every((set) => isSet(set, okey))).toBe(true);
        expect([...sets.flat(), ...rest].sort()).toEqual([...hand].sort());
        const most = Math.max(
          ...partitions(hand).map((blocks) =>
            blocks
              .filter((block) => bruteSet(block, okey))
              .reduce((sum, block) => sum + block.length, 0),
          ),
        );
        expect(sets.flat()).toHaveLength(most);
      },
    ),
    { numRuns: 150, seed: 3 },
  );
});

it('sorts pairs and keeps wild tiles loose', () => {
  const { sets, rest } = bestPairs([7, 59, 3, 55, 104, 105, 20, 9], 3);
  expect(sets).toEqual([
    [104, 105],
    [7, 59],
  ]);
  expect(rest).toEqual([9, 20, 3, 55]);
  expect(sets.every((set) => isPair(set, 3))).toBe(true);
});
