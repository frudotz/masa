/*
 * Where the laid sets lie. Everybody lays them on their own side: the one opposite at the far edge,
 * the neighbours at the left and right, the own ones next to the rack. The tiles are as large as
 * they can be while every set lies on the cloth; nothing scrolls and nothing overlaps.
 */

/** Height of a laid tile, the gap beside a set and the pitch of the lines, in tile widths. */
export const laid = { height: 1.26, gap: 0.42, line: 1.52 };
/** From the largest to the smallest tile that is tried. */
const smallest = 9;

export interface Size {
  readonly w: number;
  readonly h: number;
}
export interface Cloth {
  readonly width: number;
  readonly height: number;
  /** On a wide cloth the neighbours have columns of their own, on a tall one they share a band. */
  readonly wide: boolean;
  /** What stays free in the middle of a wide cloth, for the pile. */
  readonly core: Size;
  /** Height of the line that names a neighbour above their sets. */
  readonly head: number;
  readonly largest: number;
}
export interface Spot {
  readonly x: number;
  readonly y: number;
}
export interface Spread {
  /** Width of a tile in pixels. */
  readonly tile: number;
  /** Upper left corner of each set, in the order given. */
  readonly spots: readonly Spot[];
  /** Upper left corner and width of the names of the neighbour at the left and at the right. */
  readonly heads: Readonly<
    Record<'left' | 'right', Spot & { readonly width: number }>
  >;
}
/** A set by its length, and how many places after the own seat its owner sits. */
export type Lying = readonly [length: number, side: number];

type Line = { readonly sets: readonly number[]; readonly width: number };

/** Sets in the order in which they were laid, line after line. Null if one is wider than the band. */
function lines(
  sets: readonly Lying[],
  side: number,
  width: number,
  tile: number,
): Line[] | null {
  const all: { sets: number[]; width: number }[] = [];
  for (const [i, [length, owner]] of sets.entries()) {
    if (owner !== side) continue;
    const long = length * tile;
    if (long > width) return null;
    const last = all.at(-1);
    if (last && last.width + laid.gap * tile + long <= width) {
      last.sets.push(i);
      last.width += laid.gap * tile + long;
    } else all.push({ sets: [i], width: long });
  }
  return all;
}

const right = 1;
const far = 2;
const left = 3;
/** How a wide cloth is shared between the left, the middle and the right. */
const columns = [
  [0.3, 0.3],
  [0.27, 0.27],
  [0.34, 0.34],
  [0.38, 0.28],
  [0.28, 0.38],
  [0.22, 0.22],
  [0.42, 0.2],
  [0.2, 0.42],
  [0.3, 0.2],
  [0.2, 0.3],
] as const;
/** The part of a tall cloth's middle band that the left neighbour has. */
const shares = [0.5, 0.42, 0.58, 0.35, 0.65, 0.28, 0.72] as const;

export function spread(sets: readonly Lying[], cloth: Cloth): Spread {
  const { width, height, wide, core, head, largest } = cloth;
  for (let tile = Math.floor(largest); ; tile--) {
    const done = tile <= smallest;
    const apart = tile * 0.7;
    const deep = (list: readonly Line[]) =>
      list.length ? ((list.length - 1) * laid.line + laid.height) * tile : 0;
    const spots: Spot[] = sets.map(() => ({ x: 0, y: 0 }));
    const lay = (
      list: readonly Line[],
      x: number,
      wide: number,
      y: number,
      align: 0 | 0.5 | 1,
    ) =>
      list.forEach((line, row) => {
        let at = x + (wide - line.width) * align;
        for (const i of line.sets) {
          spots[i] = { x: at, y: y + row * laid.line * tile };
          at += (sets[i]![0] + laid.gap) * tile;
        }
      });

    for (const share of wide ? columns : shares) {
      const [w3, w1] =
        typeof share === 'number'
          ? [share * width - apart, (1 - share) * width - apart]
          : [share[0] * width - apart, share[1] * width - apart];
      const middle =
        typeof share === 'number' ? width : width - w3 - w1 - apart * 4;
      const l = lines(sets, left, w3, tile);
      const r = lines(sets, right, w1, tile);
      const f = lines(sets, far, middle, tile);
      const own = lines(sets, 0, middle, tile);
      if (!l || !r || !f || !own) {
        if (done && share === (wide ? columns : shares).at(-1))
          return { tile, spots, heads: headsAt(0, 0, w3, w1, width) };
        continue;
      }
      const [dl, dr] = [head + deep(l), head + deep(r)];
      const [df, down] = [deep(f), deep(own)];
      const band = Math.max(dl, dr);
      const fits = wide
        ? band <= height &&
          Math.max(df, down) + apart <= (height - core.h) / 2 &&
          Math.max(w3, w1) + apart * 2 <= (width - core.w) / 2
        : df + band + down + apart * 2 <= height;
      if (!fits && !done) continue;
      const between = (deepness: number) =>
        wide
          ? Math.max(0, (height - deepness) / 2)
          : Math.max(
              df + (df ? apart : 0),
              Math.min((height - band) / 2, height - down - apart - band),
            );
      const [yl, yr] = [between(dl), between(dr)];
      const x = wide ? w3 + apart * 2 : 0;
      lay(l, 0, w3, yl + head, 0);
      lay(r, width - w1, w1, yr + head, 1);
      lay(f, x, middle, 0, 0.5);
      lay(own, x, middle, height - down, 0.5);
      return { tile, spots, heads: headsAt(yl, yr, w3, w1, width) };
    }
  }
}
const headsAt = (
  yl: number,
  yr: number,
  w3: number,
  w1: number,
  width: number,
): Spread['heads'] => ({
  left: { x: 0, y: yl, width: w3 },
  right: { x: width - w1, y: yr, width: w1 },
});
