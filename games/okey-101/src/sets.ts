import { colourOf, numberOf, playsAs, isTile } from './tiles';

// Keeping the represented faces fixes the ends of runs even when a joker leads.
export type Meld = {
  readonly tiles: readonly number[];
  readonly faces: readonly number[];
};
export const points = (meld: Meld) =>
  meld.faces.reduce((s, f) => s + numberOf(f), 0);
export function validMeld({ tiles, faces }: Meld, wild: number) {
  const n = tiles.length;
  if (n < 2 || n > 13 || n !== faces.length || new Set(tiles).size !== n)
    return false;
  for (let i = 0; i < n; i++) {
    const f = faces[i]!,
      t = tiles[i]!;
    if (!isTile(t) || !isTile(f) || f >= 52 || (playsAs(t, wild) ?? f) !== f)
      return false;
  }
  const first = faces[0]!;
  if (n === 2) return first === faces[1];
  return (
    faces.every((f, i) => f === first + i && colourOf(f) === colourOf(first)) ||
    (n <= 4 &&
      new Set(faces).size === n &&
      faces.every((f) => numberOf(f) === numberOf(first)))
  );
}

const shapes: number[][] = [];
for (let f = 0; f < 52; f++) {
  // Six or more can be split without changing the sum or the used tiles.
  for (let n = 3; n <= 5 && numberOf(f) + n - 1 <= 13; n++)
    shapes.push(Array.from({ length: n }, (_, i) => f + i));
  if (f < 13) {
    const group = [f, f + 13, f + 26, f + 39];
    shapes.push(group, ...group.map((_, i) => group.toSpliced(i, 1)));
  }
}
const pairs = Array.from({ length: 52 }, (_, f) => [f, f]);
type Candidate = { mask: number; meld: Meld; value: number };
export type Plan = { melds: Meld[]; rest: number[]; score: number };

/** Exact weighted packing on at most 22 physical ids. Reserve one discard if requested.
 * A required id takes priority, then a legal finish, then score.
 * A raised opening minimum also applies to finishes. */
export function solve(
  hand: readonly number[],
  wild: number,
  mode: 'sets' | 'pairs',
  reserve = false,
  required?: number,
  setsMinimum = 101,
): Plan {
  if (hand.length > 22) throw new RangeError('Oversized rack');
  const byFace = Array<number>(52).fill(0);
  let jokers = 0;
  hand.forEach((t, i) => {
    const f = playsAs(t, wild);
    if (f === null) jokers |= 1 << i;
    else byFace[f]! |= 1 << i;
  });
  const byFirst = hand.map(() => new Map<number, Candidate>());
  for (const faces of mode === 'pairs' ? pairs : shapes) {
    const ids: number[] = [];
    function visit(i: number, mask: number) {
      if (i === faces.length) {
        const bucket = byFirst[31 - Math.clz32(mask & -mask)]!;
        const meld = { tiles: [...ids], faces: [...faces] };
        const value = points(meld) + (mode === 'pairs' ? 1000 : 0);
        if ((bucket.get(mask)?.value ?? 0) < value)
          bucket.set(mask, { mask, meld, value });
        return;
      }
      let choices = (byFace[faces[i]!]! | jokers) & ~mask;
      while (choices) {
        const bit = choices & -choices;
        ids[i] = hand[31 - Math.clz32(bit)]!;
        visit(i + 1, mask | bit);
        choices ^= bit;
      }
    }
    visit(0, 0);
  }
  const needed = required === undefined ? 0 : 1 << hand.indexOf(required);
  type Node = { value: number; pick?: Candidate; next?: Node };
  const memo = new Map<number, Node>();
  function best(mask: number, loose: boolean): Node {
    if (!mask) return { value: reserve && !loose ? -Infinity : 0 };
    const key = mask * 2 + Number(loose);
    const known = memo.get(key);
    if (known) return known;
    const first = mask & -mask;
    const skip = best(mask ^ first, true);
    let result = skip;
    for (const c of byFirst[31 - Math.clz32(first)]!.values()) {
      if ((mask & c.mask) !== c.mask) continue;
      const next = best(mask ^ c.mask, loose);
      const value = next.value + c.value + (needed & c.mask ? 100000 : 0);
      if (value > result.value) result = { value, pick: c, next };
    }
    memo.set(key, result);
    return result;
  }
  const full = (1 << hand.length) - 1;
  function unpack(node: Node): Plan {
    const melds: Meld[] = [];
    let used = 0;
    while (node.pick) {
      melds.push(node.pick.meld);
      used |= node.pick.mask;
      node = node.next!;
    }
    return {
      melds,
      rest: hand.filter((_, i) => !(used & (1 << i))),
      score: melds.reduce((s, m) => s + points(m), 0),
    };
  }
  const plan = unpack(best(full, false));
  if (reserve && mode === 'sets' && plan.rest.length > 1) {
    memo.clear();
    for (const bucket of byFirst)
      for (const c of bucket.values()) c.value += 1000 * c.meld.tiles.length;
    const finish = unpack(best(full, false));
    if (
      finish.rest.length === 1 &&
      (setsMinimum <= 101 || finish.score >= setsMinimum)
    )
      return finish;
  }
  return plan;
}
