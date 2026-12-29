import { round } from './draw';

/* Tavla: the open wooden box. Two trays hinged in the middle, 24 inlaid points, a trough for the
   checkers that are off. One point is 100 units wide. The board is drawn for the player at the
   bottom, whose home is always at the lower right. */

export type Side = 0 | 1;
export type Place = number | 'bar' | 'off';

export interface Checker {
  readonly id: number;
  readonly seat: Side;
  /** A point as the rules number it, 1 to 24, or the bar, or off the board. */
  readonly at: Place;
  /** Its place in the stack, counted from the edge of the board. */
  readonly n: number;
  /** What was moved last lies on top. */
  readonly z: number;
}

export interface TavlaShape {
  readonly width: number;
  readonly height: number;
  /** Left edge of the two trays. */
  readonly trays: readonly [number, number];
  readonly top: number;
  readonly bottom: number;
  readonly hinge: number;
  /** Where checkers that are off go: far player's, then near player's. */
  readonly troughs: readonly [Box, Box];
  /** In phones held upright the troughs are cut into the rails, above and below the homes. */
  readonly upright: boolean;
}
interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const tray = 600;
const hinge = 84;
export const radius = 45;
/** Five checkers lie side by side on a point; more of them move together. */
const free = 5;
const pitch = 92;
const thickness = 28;
export const pointLength = 452;

export const lying: TavlaShape = {
  width: 1510,
  height: 1178,
  trays: [44, 44 + tray + hinge],
  top: 44,
  bottom: 1134,
  hinge,
  troughs: [
    { x: 1360, y: 44, w: 106, h: 470 },
    { x: 1360, y: 664, w: 106, h: 470 },
  ],
  upright: false,
};
export const standing: TavlaShape = {
  width: 1312,
  height: 1404,
  trays: [14, 14 + tray + hinge],
  top: 102,
  bottom: 1302,
  hinge,
  troughs: [
    { x: 698, y: 12, w: 600, h: 78 },
    { x: 698, y: 1314, w: 600, h: 78 },
  ],
  upright: true,
};

const middle = (shape: TavlaShape) => (shape.top + shape.bottom) / 2;
/** The number of a point as seen by the player at the bottom. */
export const ownPoint = (point: number, flip: boolean): number =>
  flip ? 25 - point : point;

function column(shape: TavlaShape, own: number): { x: number; low: boolean } {
  const [left, right] = shape.trays;
  if (own <= 6) return { x: right + (6 - own) * 100, low: true };
  if (own <= 12) return { x: left + (12 - own) * 100, low: true };
  if (own <= 18) return { x: left + (own - 13) * 100, low: false };
  return { x: right + (own - 19) * 100, low: false };
}

const apart = (size: number, step: number, room: number) =>
  size > 1 ? Math.min(step, room / (size - 1)) : step;

/** Centre of checker `n` in a stack of `size`. */
export function checkerPoint(
  shape: TavlaShape,
  { at, seat, n }: Pick<Checker, 'at' | 'seat' | 'n'>,
  size: number,
  flip: boolean,
): { x: number; y: number } {
  const near = seat === (flip ? 1 : 0);
  if (at === 'bar') {
    const step = 58 + n * apart(size, pitch, 380);
    return {
      x: shape.trays[1] - shape.hinge / 2,
      y: middle(shape) + (near ? step : -step),
    };
  }
  if (at === 'off') {
    const { x, y, w, h } = shape.troughs[near ? 1 : 0];
    const along = 6 + thickness * (n + 0.5);
    return shape.upright
      ? { x: x + w - along, y: y + h / 2 }
      : { x: x + w / 2, y: near ? y + h - along : y + along };
  }
  const { x, low } = column(shape, ownPoint(at, flip));
  const step = 50 + n * apart(size, pitch, pitch * (free - 1));
  return { x: x + 50, y: low ? shape.bottom - step : shape.top + step };
}

/** What belongs to a place for a finger or a pointer. */
export function area(
  shape: TavlaShape,
  at: Place,
  near: boolean,
  flip: boolean,
): Box {
  const half = (shape.bottom - shape.top) / 2;
  if (at === 'off') return shape.troughs[near ? 1 : 0];
  if (at === 'bar')
    return {
      x: shape.trays[1] - shape.hinge,
      y: near ? middle(shape) : shape.top,
      w: shape.hinge,
      h: half,
    };
  const { x, low } = column(shape, ownPoint(at, flip));
  return { x, y: low ? middle(shape) : shape.top, w: 100, h: half };
}

export const inBox = ({ x, y, w, h }: Box, px: number, py: number): boolean =>
  px >= x && px <= x + w && py >= y && py <= y + h;

/* The 24 points as inlaid wood, for the painter and for the lines on top. */
export interface Inlay {
  readonly x: number;
  readonly base: number;
  readonly tip: number;
  readonly dark: boolean;
}
export function inlays(shape: TavlaShape): Inlay[] {
  return Array.from({ length: 24 }, (_, i) => {
    const { x, low } = column(shape, i + 1);
    const base = low ? shape.bottom : shape.top;
    return {
      x,
      base,
      tip: base + (low ? -pointLength : pointLength),
      dark: i % 2 === 0,
    };
  });
}

const tones = {
  0: {
    top: '#f4e6c6',
    side: '#c9ae7c',
    line: '#4c351b',
    groove: '#cdb588',
    dish: '#ead8b2',
    shine: '#fffaf0',
    print: '#3a2714',
  },
  1: {
    top: '#352b28',
    side: '#17110f',
    line: '#0c0807',
    groove: '#7b665b',
    dish: '#2a211f',
    shine: '#6b5950',
    print: '#f4e6c6',
  },
} as const;

/** A turned checker from above, with a dished middle. */
export function checkerArt(seat: Side): string {
  const t = tones[seat];
  return (
    `<circle cy="4" r="${radius - 1}" fill="${t.side}" stroke="${t.line}" stroke-width="2.6"/>` +
    `<circle cy="-3" r="${radius - 1}" fill="${t.top}" stroke="${t.line}" stroke-width="2.6"/>` +
    `<circle cy="-3" r="35" fill="none" stroke="${t.groove}" stroke-width="3"/>` +
    `<circle cy="-3" r="24" fill="${t.dish}" stroke="${t.groove}" stroke-width="3"/>` +
    `<path d="M-38-14A40 40 0 0 1-14-40" fill="none" stroke="${t.shine}" stroke-width="3" stroke-linecap="round"/>`
  );
}
export const printOn = (seat: Side): string => tones[seat].print;

/** The same checker on its edge, as it stands in the trough. */
export function edgeArt(seat: Side, upright: boolean): string {
  const t = tones[seat];
  const long = upright ? 35 : 43;
  const d = thickness / 2 - 1.4;
  return (
    `<g${upright ? ' transform="rotate(90)"' : ''}>` +
    `<rect x="${-long}" y="${-d}" width="${2 * long}" height="${2 * d}" rx="6" fill="${t.top}" stroke="${t.line}" stroke-width="2.4"/>` +
    `<path d="M${-long + 3} ${d - 5}H${long - 3}" stroke="${t.side}" stroke-width="5"/>` +
    `<path d="M${-long + 6} -2H${long - 6}" stroke="${t.groove}" stroke-width="2.6"/></g>`
  );
}

const bone = '#f0d9a8';
const dark = '#2e170b';

/** Eight-pointed star of two squares, inlaid in the middle of each tray. */
function star(x: number, y: number): string {
  const square = (r: number, turn: number) =>
    `M${[0, 1, 2, 3]
      .map((i) => {
        const a = turn + (i * Math.PI) / 2;
        return `${round(x + r * Math.cos(a))} ${round(y + r * Math.sin(a))}`;
      })
      .join('L')}z`;
  const both = (r: number) => square(r, 0) + square(r, Math.PI / 4);
  return (
    `<path d="${both(74)}" fill="${dark}"/><path d="${both(64)}" fill="${bone}"/>` +
    `<path d="${both(46)}" fill="#5d3019"/><path d="${square(22, 0)}" fill="${bone}"/>`
  );
}

/** A strip of small lozenges, as such boxes have along their edges. */
function strip(x: number, y: number, length: number, down: boolean): string {
  const count = Math.round(length / 26);
  const step = length / count;
  let lozenges = '';
  for (let i = 0; i < count; i++) {
    const at = round((i + 0.5) * step);
    lozenges += down
      ? `M${x} ${round(y + at - 10)}l5 10l-5 10l-5-10z`
      : `M${round(x + at - 10)} ${y}l10-5l10 5l-10 5z`;
  }
  const lines = down
    ? `M${x - 9} ${y}v${length}M${x + 9} ${y}v${length}`
    : `M${x} ${y - 9}h${length}M${x} ${y + 9}h${length}`;
  return `<path d="${lozenges}" fill="${bone}"/><path d="${lines}" fill="none" stroke="${bone}" stroke-width="2" opacity=".75"/>`;
}

function hingeArt(x: number, y: number): string {
  const screw = (sx: number, sy: number) =>
    `<circle cx="${x + sx}" cy="${y + sy}" r="4.5" fill="#8a6526"/><path d="M${x + sx - 3} ${y + sy - 2}l6 4" stroke="#4c3510" stroke-width="1.6"/>`;
  return (
    `<rect x="${x - 32}" y="${y - 34}" width="64" height="68" rx="4" fill="#c79a45" stroke="#5a3f14" stroke-width="2.4"/>` +
    `<path d="M${x} ${y - 34}v68" stroke="#5a3f14" stroke-width="7"/><path d="M${x} ${y - 32}v64" stroke="#e8c67c" stroke-width="3"/>` +
    screw(-19, -20) +
    screw(19, -20) +
    screw(-19, 20) +
    screw(19, 20)
  );
}

/** Everything of the empty board that is not the wood itself. */
export function boardArt(shape: TavlaShape): string {
  const { trays, top, bottom, width, height, troughs, upright } = shape;
  const deep = bottom - top;
  let out = '';
  for (const { x, base, tip, dark: isDark } of inlays(shape)) {
    const s = Math.sign(tip - base);
    out +=
      `<path d="M${x + 3} ${base}L${x + 50} ${tip}L${x + 97} ${base}z" fill="none" stroke="${dark}" stroke-width="3" stroke-linejoin="round"/>` +
      `<path d="M${x + 19} ${base}L${x + 50} ${tip - s * 150}L${x + 81} ${base}" fill="none" stroke="${isDark ? bone : '#6b3a1e'}" stroke-width="2.6" opacity=".8"/>` +
      `<path d="M${x + 50} ${tip + s * 24}l8 ${-s * 14}l-8 ${-s * 14}l-8 ${s * 14}z" fill="${isDark ? bone : dark}" stroke="${dark}" stroke-width="2"/>`;
  }
  for (const x of trays) {
    out += star(x + tray / 2, middle(shape));
    // The rails stand above the trays: their shadow, then the edge.
    out +=
      `<path d="M${x} ${top}h${tray}v9H${x + 9}V${bottom}H${x}z" fill="${dark}" opacity=".45"/>` +
      `<path d="M${x} ${top}h${tray}v${deep}h${-tray}z" fill="none" stroke="${dark}" stroke-width="4"/>`;
  }
  const seam = trays[1] - hinge / 2;
  out +=
    `<path d="M${seam} 0V${height}" stroke="${dark}" stroke-width="5"/><path d="M${seam + 3.4} 0V${height}" stroke="#a9713f" stroke-width="1.6"/>` +
    hingeArt(seam, top + 70) +
    hingeArt(seam, bottom - 70);
  for (const { x, y, w, h } of troughs)
    out +=
      `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="#3a1f10" stroke="${dark}" stroke-width="3"/>` +
      `<path d="M${x + 4} ${y + h - 6}V${y + 8}q0-4 4-4H${x + w - 8}" fill="none" stroke="#1d0e06" stroke-width="7" opacity=".8"/>` +
      `<path d="M${x + 6} ${y + h + 1}h${w - 12}" stroke="#a9713f" stroke-width="2"/>`;
  if (upright)
    for (const y of [51, height - 51]) out += strip(trays[0], y, tray, false);
  else {
    const right = troughs[0].x + troughs[0].w;
    for (const y of [22, height - 22])
      out +=
        strip(trays[0], y, tray, false) +
        strip(trays[1], y, right - trays[1], false);
    for (const x of [22, width - 22]) out += strip(x, top, deep, true);
  }
  return out;
}

let lastId = 0;
let lastZ = 0;
export const nextZ = (): number => ++lastZ;

/** The checkers of a position. `board` counts the first seat's as positive. */
export function checkersOf(position: {
  readonly board: readonly number[];
  readonly bar: readonly [number, number];
  readonly off: readonly [number, number];
}): Checker[] {
  const stack = (seat: Side, at: Place, size: number): Checker[] =>
    Array.from({ length: size }, (_, n) => ({
      id: ++lastId,
      seat,
      at,
      n,
      z: nextZ(),
    }));
  return [
    ...position.board.flatMap((count, index) =>
      stack(count > 0 ? 0 : 1, index + 1, Math.abs(count)),
    ),
    ...([0, 1] as const).flatMap((seat) => [
      ...stack(seat, 'bar', position.bar[seat]),
      ...stack(seat, 'off', position.off[seat]),
    ]),
  ];
}
