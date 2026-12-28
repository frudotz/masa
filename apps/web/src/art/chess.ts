import { round } from './draw';

/* Staunton pieces, drawn for this project. Each piece is a stack of turned parts in a 100 by 100
   box, standing on a printed vinyl roll-up mat with one square of 100 units. */

type Pair = readonly [number, number];

/** Turned part: right-hand profile [x offset, y] with curves, mirrored around x = 50. */
const turned = (
  start: Pair,
  segments: readonly (readonly number[])[],
): string => {
  let d = `M${50 + start[0]} ${start[1]}`;
  const points: Pair[][] = [[start]];
  for (const s of segments) {
    const p: Pair[] = [];
    for (let i = 0; i < s.length; i += 2) p.push([s[i]!, s[i + 1]!]);
    d +=
      (p.length === 3 ? 'C' : 'L') +
      p.map(([x, y]) => `${round(50 + x)} ${round(y)}`).join(' ');
    points.push(p);
  }
  const end = (i: number): Pair => points[i]!.at(-1)!;
  const last = end(points.length - 1);
  d += `L${round(50 - last[0])} ${last[1]}`;
  for (let i = points.length - 1; i > 0; i--) {
    const p = points[i]!;
    const prev = end(i - 1);
    const back = p.length === 3 ? [p[1]!, p[0]!, prev] : [prev];
    d +=
      (p.length === 3 ? 'C' : 'L') +
      back.map(([x, y]) => `${round(50 - x)} ${round(y)}`).join(' ');
  }
  return `<path d="${d}Z"/>`;
};
const ring = (w: number, y: number, h: number, r = h / 2) =>
  `<rect x="${50 - w}" y="${y}" width="${2 * w}" height="${h}" rx="${r}"/>`;
const foot = (w: number) =>
  turned(
    [w - 11, 74],
    [
      [w - 9, 79, w - 3, 79, w - 2, 85],
      [w - 2, 86],
    ],
  ) + ring(w, 85, 8, 2.5);
const stem = (top: number, y: number, bottom: number) =>
  turned([top, y], [[top + 0.5, y + 14, bottom - 3, 66, bottom, 76]]);

const shapes: Readonly<Record<string, string>> = {
  p:
    foot(25) +
    stem(6.5, 47, 14) +
    ring(14, 44.5, 5.5) +
    `<circle cx="50" cy="33" r="13"/>`,
  r:
    foot(28) +
    turned([13, 40], [[13, 55, 14, 66, 18, 76]]) +
    turned(
      [13, 41],
      [
        [13, 37, 18, 38, 19, 34],
        [19, 33],
      ],
    ) +
    `<path d="M29 35V19h9v6h7v-6h10v6h7v-6h9v16z"/>`,
  b:
    foot(26) +
    stem(6, 48, 15) +
    ring(14, 47, 5) +
    ring(10.5, 42.5, 5) +
    turned(
      [0.5, 15],
      [
        [7, 20, 13, 27, 13, 34],
        [13, 39, 10, 42, 8, 43.5],
      ],
    ) +
    `<circle cx="50" cy="13.5" r="4.2"/>` +
    `<path class="ic" d="M57.5 22.5L49.5 33"/>`,
  q:
    foot(28) +
    stem(7, 46, 17) +
    ring(16, 45, 5) +
    ring(11.5, 40.5, 5) +
    turned(
      [9.5, 41],
      [
        [12, 33, 16.5, 27, 21.5, 19],
        [14.5, 23],
        [12, 14.5],
        [6, 21.5],
        [0, 13],
      ],
    ) +
    `<circle cx="50" cy="10.5" r="4.2"/>`,
  k:
    foot(28) +
    stem(7.5, 46, 17) +
    ring(16.5, 45, 5) +
    ring(12, 40.5, 5) +
    turned(
      [9.5, 41],
      [
        [11, 33, 13, 29, 15.5, 23],
        [12, 18.5, 6, 17.5, 0, 17.5],
      ],
    ) +
    `<path d="M47.6 18v-4.6h-4.4V8.8h4.4V4.4h4.8v4.4h4.4v4.6h-4.4V18z"/>`,
  n:
    foot(27) +
    ring(20, 72.5, 5.5) +
    `<path d="M69.5 73C72.5 52 69 31 54.5 21.5L52.5 11.5L46 19C38.5 21 34.5 26.5 32 33.5C29.5 40 25 44.5 21.8 49.5C19.3 53.5 20.8 58.8 24.8 60.3C27.3 61.3 29.3 60.3 31 58.3C33.8 58.8 36.8 57.6 39 55.3C42.5 54.6 45.8 53 48 50.3C47 58.5 35 62 32 73Z"/>` +
    `<path class="ic" d="M53 24.5C62.5 34 65.5 50 63.5 66M57.5 41.5C59 49 58.5 58 56.5 66M26.2 52.4l2.4-1.4M25 60.2C27.5 57.5 30 56.6 33 56.2"/>` +
    `<circle class="goz" cx="40.5" cy="31.5" r="2.3"/>`,
};
const looks = {
  w: {
    a: '#fffdf6',
    b: '#d9cfb9',
    line: '#2b2320',
    part: '#2b2320',
    width: 2.6,
    inner: '#2b2320',
  },
  b: {
    a: '#4b4542',
    b: '#221d1c',
    line: '#120e0e',
    part: '#8b8078',
    width: 1.3,
    inner: '#c9beb3',
  },
};

export const chessKinds = ['p', 'n', 'b', 'r', 'q', 'k'] as const;

/** Symbols for all twelve pieces. Ids carry a prefix so that several boards can share a page. */
export function chessSymbols(prefix: string): string {
  return Object.entries(looks)
    .map(([tone, look]) => {
      const gradient = `<linearGradient id="${prefix}g${tone}" x1="0" x2="1" y1="0" y2=".25"><stop offset=".1" stop-color="${look.a}"/><stop offset=".5" stop-color="${look.a}"/><stop offset=".95" stop-color="${look.b}"/></linearGradient>`;
      return (
        gradient +
        Object.entries(shapes)
          .map(([kind, shape]) => {
            // Dark pieces get a wider rim behind them, so that they stay clear on dark squares.
            const rim =
              tone === 'b'
                ? `<g fill="${look.line}" stroke="${look.line}" stroke-width="4.6" stroke-linejoin="round">${shape.replaceAll(/<(path|circle) class=[^>]*>/g, '')}</g>`
                : '';
            const drawn = shape
              .replaceAll(
                'class="ic"',
                `fill="none" stroke="${look.inner}" stroke-width="2.2" stroke-linecap="round"`,
              )
              .replaceAll('class="goz"', `fill="${look.inner}" stroke="none"`);
            return `<symbol id="${prefix}${tone}${kind}" viewBox="0 0 100 100" overflow="visible">${rim}<g fill="url(#${prefix}g${tone})" stroke="${look.part}" stroke-width="${look.width}" stroke-linejoin="round">${drawn}</g></symbol>`;
          })
          .join('')
      );
    })
    .join('');
}

/** Symbol id of a piece letter as the rules write it: capitals are White. */
export const chessSymbol = (prefix: string, kind: string): string =>
  prefix + (kind === kind.toUpperCase() ? 'w' : 'b') + kind.toLowerCase();

/** The dark squares, one path. */
export const darkSquares: string = Array.from({ length: 64 }, (_, i) => i)
  .filter((i) => ((i % 8) + (i >> 3)) % 2 === 1)
  .map((i) => `M${(i % 8) * 100} ${(i >> 3) * 100}h100v100h-100z`)
  .join('');
