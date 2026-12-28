/* Kızma Birader: printed cardboard, an 11 by 11 cross with 40 cells, and plastic pawns.
   One cell is 100 units. Corners are the ones of the rules (clockwise from the first seat);
   slots are places on the screen, 0 at the bottom left and then clockwise. */

type Point = readonly [x: number, y: number];

const track: readonly Point[] = (() => {
  const cells: Point[] = [];
  const go = (x: number, y: number, dx: number, dy: number, steps: number) => {
    for (let i = 0; i < steps; i++) cells.push([x + dx * i, y + dy * i]);
  };
  go(0, 4, 1, 0, 4);
  go(4, 4, 0, -1, 4);
  go(4, 0, 1, 0, 2);
  go(6, 0, 0, 1, 4);
  go(6, 4, 1, 0, 4);
  go(10, 4, 0, 1, 2);
  go(10, 6, -1, 0, 4);
  go(6, 6, 0, 1, 4);
  go(6, 10, -1, 0, 2);
  go(4, 10, 0, -1, 4);
  go(4, 6, -1, 0, 4);
  go(0, 6, 0, -1, 2);
  return cells;
})();

const slots = [
  { start: 30, yard: [0, 7], home: [5, 9, 0, -1] },
  { start: 0, yard: [0, 0], home: [1, 5, 1, 0] },
  { start: 10, yard: [7, 0], home: [5, 1, 0, 1] },
  { start: 20, yard: [7, 7], home: [9, 5, -1, 0] },
] as const;

/** One look per corner: fill, dark edge, light edge, and what is printed on the fill. */
export const raceColours = [
  { fill: '#cf2f23', dark: '#8f1a12', light: '#ee6a58', print: '#fff' },
  { fill: '#1c7a45', dark: '#0d4d29', light: '#4aa671', print: '#fff' },
  { fill: '#1f5cab', dark: '#103a74', light: '#5a90d6', print: '#fff' },
  { fill: '#f2b61c', dark: '#a97406', light: '#ffd968', print: '#231c10' },
] as const;

/** Printed marks, so colour is never the only sign. Centred, about 20 units wide. */
export const raceMarks = [
  '<circle r="10"/>',
  '<path d="M0-12L12 9H-12z"/>',
  '<path d="M-9.5-9.5h19v19h-19z"/>',
  '<path d="M0-13L13 0L0 13L-13 0z"/>',
] as const;

function yardPlaces(slot: number): Point[] {
  const [x, y] = slots[slot]!.yard;
  return [
    [x + 1.28, y + 1.0],
    [x + 2.72, y + 1.0],
    [x + 1.28, y + 2.28],
    [x + 2.72, y + 2.28],
  ];
}

/**
 * Centre of a pawn's cell in units. `progress` counts as in the rules: 0 yard, 1 to 40 on the
 * track, 41 to 44 at home. `place` is the hole used in the yard.
 */
export function racePoint(
  slot: number,
  progress: number,
  place: number,
): { x: number; y: number } {
  const at = ([x, y]: Point) => ({ x: x * 100, y: y * 100 });
  if (progress === 0) return at(yardPlaces(slot)[place]!);
  const { start, home } = slots[slot]!;
  if (progress <= 40) {
    const [x, y] = track[(start + progress - 1) % 40]!;
    return at([x + 0.5, y + 0.5]);
  }
  const [x, y, dx, dy] = home;
  const step = progress - 41;
  return at([x + dx * step + 0.5, y + dy * step + 0.5]);
}

/** Middle of the name line in a yard, and its corner. */
export function yardBox(slot: number): { x: number; y: number } {
  const [x, y] = slots[slot]!.yard;
  return { x: x === 0 ? 0 : 715, y: y === 0 ? 0 : 715 };
}

/** Pawn with its foot on 0,0. Light comes from the upper left, as on every piece in Masa. */
export function pawnArt(corner: number): string {
  const { fill, dark, light, print } = raceColours[corner]!;
  return (
    `<path d="M-29-1C-29-13-13-15-10.5-52H10.5C13-15 29-13 29-1C29 8 16 14 0 14S-29 8-29-1Z" fill="${fill}" stroke="${dark}" stroke-width="3.4" stroke-linejoin="round"/>` +
    `<path d="M10.5-51C13-15 29-13 29-1C29 7 18 12.5 4 13C15 5 7-20 5-51Z" fill="${dark}" opacity=".5"/>` +
    `<path d="M-6-44C-7-25-11-14-19-7" fill="none" stroke="${light}" stroke-width="4.5" stroke-linecap="round"/>` +
    `<circle cy="-65" r="19.5" fill="${fill}" stroke="${dark}" stroke-width="3.4"/>` +
    `<path d="M12-78A18 18 0 0 1-2-47.5A24 24 0 0 0 12-78Z" fill="${dark}" opacity=".5"/>` +
    `<ellipse cx="-7" cy="-72" rx="6" ry="4.2" fill="${light}" transform="rotate(-35 -7 -72)"/>` +
    `<g fill="${print}" transform="translate(1 -7) scale(.62 .56)">${raceMarks[corner]}</g>`
  );
}

const cell = (x: number, y: number, fill = '#fff', extra = '') =>
  `<g transform="translate(${x * 100 + 50} ${y * 100 + 50})"><circle r="39" fill="${fill}" stroke="#2a211a" stroke-width="5"/>${extra}</g>`;

export const raceViewBox = '-4 -6 1108 1126';

/** The printed board, turned so that `bottom` is the corner at the bottom left. */
export function raceBoardArt(bottom: number): string {
  const look = slots.map((_, slot) => (slot + bottom) % 4);
  let s =
    '<rect x="4" y="14" width="1092" height="1100" rx="16" fill="#8d8168"/><rect width="1100" height="1100" rx="16" fill="#f8f1dc"/>';
  slots.forEach((slot, i) => {
    const left = slot.yard[0] === 0;
    const top = slot.yard[1] === 0;
    const { x, y } = yardBox(i);
    const r = (isLeft: boolean, isTop: boolean) =>
      isLeft === left && isTop === top
        ? 16
        : isLeft !== left && isTop !== top
          ? 60
          : 0;
    const [tl, tr, br, bl] = [
      r(true, true),
      r(false, true),
      r(false, false),
      r(true, false),
    ];
    s += `<path d="M${x + tl} ${y}H${x + 385 - tr}a${tr} ${tr} 0 0 1 ${tr} ${tr}V${y + 385 - br}a${br} ${br} 0 0 1-${br} ${br}H${x + bl}a${bl} ${bl} 0 0 1-${bl}-${bl}V${y + tl}a${tl} ${tl} 0 0 1 ${tl}-${tl}z" fill="${raceColours[look[i]!]!.fill}"/>`;
    for (const [hx, hy] of yardPlaces(i))
      s += `<circle cx="${hx * 100}" cy="${hy * 100}" r="43" fill="#f8f1dc" stroke="#2a211a" stroke-width="5"/>`;
  });
  s += `<path d="M${track.map(([x, y]) => `${x * 100 + 50} ${y * 100 + 50}`).join('L')}Z" fill="none" stroke="#2a211a" stroke-width="7"/>`;
  slots.forEach(({ home: [x, y, dx, dy] }, i) => {
    s += `<path d="M${(x - dx) * 100 + 50} ${(y - dy) * 100 + 50}l${dx * 400} ${dy * 400}" stroke="${raceColours[look[i]!]!.fill}" stroke-width="16"/>`;
  });
  track.forEach(([x, y], i) => {
    const own = slots.findIndex(({ start }) => start === i);
    if (own < 0) {
      s += cell(x, y);
      return;
    }
    const [nx, ny] = track[(i + 1) % 40]!;
    const angle = (Math.atan2(ny - y, nx - x) * 180) / Math.PI;
    const { fill, print } = raceColours[look[own]!]!;
    s += cell(
      x,
      y,
      fill,
      `<path d="M-20-7H2V-19L23 0L2 19V7H-20z" fill="${print}" transform="rotate(${angle})"/>`,
    );
  });
  slots.forEach(({ home: [x, y, dx, dy] }, i) => {
    const { fill, print } = raceColours[look[i]!]!;
    for (let k = 0; k < 4; k++)
      s += cell(
        x + dx * k,
        y + dy * k,
        fill,
        `<g fill="${print}" transform="scale(1.35)">${raceMarks[look[i]!]}</g>`,
      );
  });
  // The four colours meet in the middle, and the cardboard folds there.
  s += `<g transform="translate(550 550) rotate(45)">${look.map((c, i) => `<path d="M0 0H-30V30H0z" transform="rotate(${i * 90})" fill="${raceColours[c]!.fill}"/>`).join('')}</g>`;
  s +=
    '<path d="M549 0V1100" stroke="#2a211a" stroke-width="1.5" opacity=".22"/><path d="M551.5 0V1100" stroke="#fff" stroke-width="2" opacity=".35"/>';
  return s;
}
