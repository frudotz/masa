import { round } from './draw';

/* A real die: a cube turned in 3D and drawn as polygons, so it can rest at any angle and roll. */

type Vector = readonly [number, number, number];
type Matrix = readonly [Vector, Vector, Vector];

const times = (a: Matrix, b: Matrix): Matrix =>
  a.map((row) =>
    [0, 1, 2].map((j) => row.reduce((sum, v, k) => sum + v * b[k]![j]!, 0)),
  ) as unknown as Matrix;
const turnX = (t: number): Matrix => [
  [1, 0, 0],
  [0, Math.cos(t), -Math.sin(t)],
  [0, Math.sin(t), Math.cos(t)],
];
const turnY = (t: number): Matrix => [
  [Math.cos(t), 0, Math.sin(t)],
  [0, 1, 0],
  [-Math.sin(t), 0, Math.cos(t)],
];
const turnZ = (t: number): Matrix => [
  [Math.cos(t), -Math.sin(t), 0],
  [Math.sin(t), Math.cos(t), 0],
  [0, 0, 1],
];
const apply = (m: Matrix, v: Vector): Vector =>
  m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]) as unknown as Vector;

/* Normal and the two axes in the plane of each face. Opposite faces add up to seven. */
const faces: readonly (readonly [number, Vector, Vector, Vector])[] = [
  [1, [0, 0, 1], [1, 0, 0], [0, 1, 0]],
  [6, [0, 0, -1], [1, 0, 0], [0, -1, 0]],
  [2, [0, -1, 0], [1, 0, 0], [0, 0, 1]],
  [5, [0, 1, 0], [1, 0, 0], [0, 0, -1]],
  [3, [1, 0, 0], [0, 1, 0], [0, 0, 1]],
  [4, [-1, 0, 0], [0, -1, 0], [0, 0, 1]],
];
const o = 0.46;
const diagonal = [
  [-o, o],
  [o, -o],
] as const;
const others = [
  [-o, -o],
  [o, o],
] as const;
const pips: Readonly<Record<number, readonly (readonly [number, number])[]>> = {
  1: [[0, 0]],
  2: diagonal,
  3: [...diagonal, [0, 0]],
  4: [...diagonal, ...others],
  5: [...diagonal, ...others, [0, 0]],
  6: [...diagonal, ...others, [0, o], [0, -o]],
};
/* The turn that brings each value to the top. */
const up: Readonly<Record<number, Matrix>> = {
  1: turnX(0),
  6: turnX(Math.PI),
  2: turnX(-Math.PI / 2),
  5: turnX(Math.PI / 2),
  3: turnY(-Math.PI / 2),
  4: turnY(Math.PI / 2),
};
const seenFrom = turnX(-0.62);

/**
 * The die with `value` on top. `left` is the part of the roll still to come, from 1 to 0, and
 * `rest` how it lies in the end.
 */
export function dieArt(value: number, left = 0, rest = 0.5): string {
  const tumbling = times(
    turnX(left * 9),
    times(turnY(left * 7), up[value] ?? up[1]!),
  );
  const turned = times(seenFrom, times(turnZ(rest + left * 5), tumbling));
  const at = (v: Vector) => {
    const [x, y] = apply(turned, v);
    return [round(50 + x * 30), round(50 - y * 30)] as const;
  };
  let out = '';
  for (const [face, normal, u, w] of faces) {
    const n = apply(turned, normal);
    if (n[2] < 0.02) continue;
    const light = Math.max(0, n[0] * -0.35 + n[1] * 0.55 + n[2] * 0.76);
    const tone = Math.round(196 + 58 * light);
    const fill = `rgb(${tone},${tone - 3},${tone - 13})`;
    const point = (a: number, b: number, k: number, lift: number) =>
      at(
        [0, 1, 2].map(
          (i) => normal[i]! * lift + (u[i]! * a + w[i]! * b) * k,
        ) as unknown as Vector,
      );
    const outline = [
      point(-1, -1, 0.84, 1),
      point(1, -1, 0.84, 1),
      point(1, 1, 0.84, 1),
      point(-1, 1, 0.84, 1),
    ];
    out += `<polygon points="${outline.join(' ')}" fill="${fill}" stroke="${fill}" stroke-width="9.4" stroke-linejoin="round"/>`;
    const uu = apply(turned, u);
    const ww = apply(turned, w);
    const r = face === 1 ? 6.6 : 5.3;
    for (const [a, b] of pips[face]!) {
      const [x, y] = point(a, b, 1, 1.1);
      const matrix = [uu[0] * r, -uu[1] * r, ww[0] * r, -ww[1] * r, x, y];
      out += `<circle r="1" transform="matrix(${matrix.map(round).join(' ')})" fill="#1c1a19"/>`;
    }
  }
  return out;
}
