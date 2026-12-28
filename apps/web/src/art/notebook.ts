import { round, wobble } from './draw';

/* Amiral Battı: a page of squared paper and a pen. One printed square is one sea cell, 40 units. */

export const cellSize = 40;
export const pen = { blue: '#1c3f94', red: '#c22a22' } as const;

type Random = () => number;
export type Hull = {
  readonly length: number;
  /** Top left cell, 0 to 99. */
  readonly at: number;
  readonly direction: 'across' | 'down';
};

/** A pen line: slightly bowed, ends a little past the mark, never the same twice. */
export function penLine(
  random: Random,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  shake = 1.3,
): string {
  const j = () => (random() - 0.5) * 2 * shake;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const at = (part: number) =>
    `${round(x1 + dx * part + j())} ${round(y1 + dy * part + j())}`;
  return `M${at(0)}C${at(0.3)} ${at(0.7)} ${at(1)}`;
}

export const penStroke = (path: string, colour: string, width: number) =>
  `<path d="${path}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;

const corner = (cell: number) => ({
  x: (cell % 10) * cellSize,
  y: Math.floor(cell / 10) * cellSize,
});

/** A cross gone over twice. */
export function hitMark(cell: number): string {
  const random = wobble(cell + 101);
  const x = corner(cell).x + 20;
  const y = corner(cell).y + 20;
  const a = 11;
  return penStroke(
    penLine(random, x - a, y - a, x + a, y + a, 2) +
      penLine(random, x + a, y - a, x - a, y + a, 2),
    pen.red,
    4.4,
  );
}

/** A small filled dot. */
export function missMark(cell: number): string {
  const random = wobble(cell + 501);
  const x = corner(cell).x + 20 + (random() - 0.5) * 3;
  const y = corner(cell).y + 20 + (random() - 0.5) * 3;
  const at = (dx: number, dy: number) => `${round(x + dx)} ${round(y + dy)}`;
  return penStroke(
    `M${at(-3, -1)}C${at(-1, -5)} ${at(5, -3)} ${at(3, 2)}S${at(-4, 4)} ${at(-2, 0)}`,
    pen.blue,
    6.2,
  );
}

/** Ship outline: hull with a pointed bow, hatched in pen. */
export function shipArt(
  { length, at, direction }: Hull,
  colour: string = pen.blue,
): string {
  const random = wobble(at + length * 7);
  const across = direction === 'across';
  const long = length * cellSize;
  const { x, y } = corner(at);
  const p = (a: number, b: number): [number, number] =>
    across ? [x + a, y + b] : [x + b, y + a];
  const outline = [
    p(5, 6),
    p(long - 15, 5),
    p(long - 3, 20),
    p(long - 15, 35),
    p(5, 34),
    p(5, 6),
  ];
  let hull = '';
  for (let i = 0; i < 5; i++)
    hull += penLine(random, ...outline[i]!, ...outline[i + 1]!, 1);
  let hatch = '';
  for (let a = 14; a < long - 12; a += 8.5)
    hatch += penLine(random, ...p(a - 5, 32), ...p(a + 5, 8), 0.9);
  return penStroke(hatch, colour, 1.1) + penStroke(hull, colour, 2.6);
}

/** A sunk ship is ringed in red, as people do. */
export function sunkRing({ length, at, direction }: Hull): string {
  const random = wobble(at + length * 13);
  const across = direction === 'across';
  const { x, y } = corner(at);
  const right = x + (across ? length : 1) * cellSize + 3;
  const bottom = y + (across ? 1 : length) * cellSize + 3;
  const left = x - 3;
  const top = y - 3;
  return penStroke(
    penLine(random, left, top, right, top, 1.6) +
      penLine(random, right, top, right, bottom, 1.6) +
      penLine(random, right, bottom, left, bottom, 1.6) +
      penLine(random, left, bottom, left, top, 1.6),
    pen.red,
    2.6,
  );
}

/** The drawn frame with letters and numbers around a sea; the origin is cell A1. */
export function seaFrame(seed: number): string {
  const random = wobble(seed);
  const edge =
    penLine(random, -1, 0, 401, 0, 1.6) +
    penLine(random, 399, 0, 401, 400, 1.6) +
    penLine(random, 399, 400, 1, 400, 1.6) +
    penLine(random, -1, 400, 1, 0, 1.6);
  let marks = '';
  for (let i = 0; i < 10; i++) {
    const near = () => (random() - 0.5) * 3;
    marks += `<text x="${round(i * cellSize + 20 + near())}" y="${round(-10 + near())}">${'ABCDEFGHIJ'[i]}</text>`;
    marks += `<text x="${round(-19 + near())}" y="${round(i * cellSize + 30 + near())}">${i + 1}</text>`;
  }
  return (
    penStroke(edge, pen.blue, 3) +
    `<g font-family="Patrick Hand" font-size="28" fill="${pen.blue}" text-anchor="middle">${marks}</g>`
  );
}

const cellOf = (name: string) =>
  'ABCDEFGHIJ'.indexOf(name[0]!) + 10 * (Number.parseInt(name.slice(1)) - 1);

/** A small open notebook with a game under way, for the table at home and in the room. */
export function openNotebook(): string {
  const mine: Hull[] = [
    { length: 5, at: cellOf('B3'), direction: 'down' },
    { length: 4, at: cellOf('E2'), direction: 'across' },
    { length: 3, at: cellOf('F9'), direction: 'across' },
    { length: 3, at: cellOf('I5'), direction: 'down' },
    { length: 2, at: cellOf('D6'), direction: 'across' },
  ];
  const marks = (text: string) =>
    text
      .split(' ')
      .map((shot) => (shot.endsWith('x') ? hitMark : missMark)(cellOf(shot)))
      .join('');
  let lines = '';
  for (let i = 1; i < 24; i++) lines += `M${i * cellSize} 0V520`;
  for (let i = 1; i < 13; i++) lines += `M0 ${i * cellSize}H960`;
  const page = (x: number, body: string) =>
    `<g transform="translate(${x} 80)">${body}</g>`;
  return (
    '<svg viewBox="-6 -6 972 540" aria-hidden="true"><path d="M8 8H952a8 8 0 0 1 8 8V520a8 8 0 0 1-8 8H8a8 8 0 0 1-8-8V16a8 8 0 0 1 8-8z" fill="#24496b"/><path d="M6 0H954a4 4 0 0 1 4 4V516a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V4a4 4 0 0 1 4-4z" fill="#fdfdfb"/>' +
    `<path d="${lines}" stroke="#a9c3df" stroke-width="1.8"/>` +
    '<path d="M462 0h18v520h-18z" fill="#33506b" opacity=".13"/><path d="M480 0h12v520h-12z" fill="#33506b" opacity=".07"/><path d="M480 0V520" stroke="#33506b" stroke-width="2" opacity=".5"/>' +
    page(
      40,
      seaFrame(3) +
        mine.map((ship) => shipArt(ship)).join('') +
        marks('E2x F2x G2x H2x C5 G4 E9 J8') +
        sunkRing(mine[1]!),
    ) +
    page(
      520,
      seaFrame(13) +
        marks('F7x F8x F9x C5x B2 J3 D7 G5 E5 H8') +
        sunkRing({ length: 3, at: cellOf('F7'), direction: 'down' }),
    ) +
    '</svg>'
  );
}
