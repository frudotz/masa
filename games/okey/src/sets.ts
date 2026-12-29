import { faceCount, playsAs } from './tiles';

/** Naturals grouped by the face they count as, plus the number of wild tiles. */
export type Count = { readonly faces: number[]; wild: number };

export function count(hand: readonly number[], okey: number): Count {
  const faces = new Array<number>(faceCount).fill(0);
  let wild = 0;
  for (const tile of hand) {
    const face = playsAs(tile, okey);
    if (face === null) wild++;
    else faces[face]!++;
  }
  return { faces, wild };
}

function isGroup(naturals: readonly number[], size: number): boolean {
  if (size < 3 || size > 4) return false;
  const first = naturals[0]!;
  return (
    naturals.every((face) => face % 13 === first % 13) &&
    new Set(naturals).size === naturals.length
  );
}

function isRun(naturals: readonly number[], size: number): boolean {
  if (size < 3 || size > 13) return false;
  const colour = (naturals[0]! / 13) | 0;
  if (
    naturals.some((face) => ((face / 13) | 0) !== colour) ||
    new Set(naturals).size !== naturals.length
  )
    return false;
  // Position 14 is the 1 played after the 13. Nothing follows it.
  for (let start = 1; start + size - 1 <= 14; start++) {
    const end = start + size - 1;
    if (
      naturals.every((face) => {
        const n = (face % 13) + 1;
        return (n >= start && n <= end) || (n === 1 && end === 14);
      })
    )
      return true;
  }
  return false;
}

/** A run or a group of three or more tiles, in any order. */
export function isSet(set: readonly number[], okey: number): boolean {
  const naturals = set
    .map((tile) => playsAs(tile, okey))
    .filter((face) => face !== null);
  if (!naturals.length) return false;
  return isGroup(naturals, set.length) || isRun(naturals, set.length);
}

export function isPair(pair: readonly number[], okey: number): boolean {
  if (pair.length !== 2) return false;
  const [a, b] = pair.map((tile) => playsAs(tile, okey));
  return a === null || b === null || a === b;
}

/** Every face combination that can be a set. Longer runs split into these. */
export const shapes: readonly (readonly number[])[] = (() => {
  const all: number[][] = [];
  for (let number = 0; number < 13; number++) {
    const four = [0, 13, 26, 39].map((base) => base + number);
    for (const skip of four) all.push(four.filter((face) => face !== skip));
    all.push(four);
  }
  for (let base = 0; base < faceCount; base += 13)
    for (let size = 3; size <= 5; size++)
      for (let start = 0; start + size <= 14; start++)
        all.push(
          Array.from({ length: size }, (_, i) => base + ((start + i) % 13)),
        );
  return all;
})();

export const shapesWith: readonly (readonly (readonly number[])[])[] =
  Array.from({ length: faceCount }, (_, face) =>
    shapes.filter((shape) => shape.includes(face)),
  );

/** Faces of each set, `null` standing for a wild tile, or null if impossible. */
function split(
  { faces, wild }: Count,
  left: number,
  failed: Set<string>,
): (number | null)[][] | null {
  if (left === 0) return [];
  let first = 0;
  while (first < faceCount && !faces[first]) first++;
  // Wild tiles alone never form a set; a larger set above already took them.
  if (first === faceCount) return null;
  const key = `${faces.join('')}/${wild}`;
  if (failed.has(key)) return null;
  for (const shape of shapesWith[first]!) {
    const set: (number | null)[] = [];
    let used = 0;
    for (const face of shape) {
      if (faces[face]) {
        faces[face]--;
        set.push(face);
      } else {
        used++;
        set.push(null);
      }
    }
    const rest =
      used <= wild
        ? split({ faces, wild: wild - used }, left - set.length, failed)
        : null;
    for (const face of set) if (face !== null) faces[face]!++;
    if (rest) return [set, ...rest];
  }
  failed.add(key);
  return null;
}

/** Swap faces for the physical tiles of the hand. */
function place(
  hand: readonly number[],
  okey: number,
  layout: readonly (readonly (number | null)[])[],
): number[][] {
  const left = [...hand];
  return layout.map((set) =>
    set.map(
      (face) =>
        left.splice(
          left.findIndex((tile) => playsAs(tile, okey) === face),
          1,
        )[0]!,
    ),
  );
}

/** A way to lay the whole hand out as runs and groups, or null. */
export function solveSets(
  hand: readonly number[],
  okey: number,
): number[][] | null {
  const layout = split(count(hand, okey), hand.length, new Set());
  return layout && place(hand, okey, layout);
}

/** Seven pairs from fourteen tiles, or null. */
export function solvePairs(
  hand: readonly number[],
  okey: number,
): number[][] | null {
  if (hand.length !== 14) return null;
  const { faces, wild } = count(hand, okey);
  const layout: (number | null)[][] = [];
  let free = wild;
  for (const [face, n] of faces.entries()) {
    for (let i = 1; i < n; i += 2) layout.push([face, face]);
    if (n % 2) {
      if (!free--) return null;
      layout.push([face, null]);
    }
  }
  for (; free >= 2; free -= 2) layout.push([null, null]);
  return place(hand, okey, layout);
}

export function isWinningLayout(
  layout: readonly (readonly number[])[],
  okey: number,
): 'pairs' | 'sets' | null {
  if (layout.length === 7 && layout.every((set) => isPair(set, okey)))
    return 'pairs';
  return layout.every((set) => isSet(set, okey)) ? 'sets' : null;
}
