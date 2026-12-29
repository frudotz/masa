import { round } from './draw';

/* A classic pack of 52, drawn by us: index, pips and three simple court figures.
   A card is 200 by 280 units with the origin in its middle. */

export type PackSuit = 'spades' | 'hearts' | 'diamonds' | 'clubs';
export type PackFace = {
  readonly suit: PackSuit;
  /** 1 is the ace, 11 the jack, 12 the queen and 13 the king. */
  readonly rank: number;
};

export const packHeight = 1.4;
const paper = '#fffdf6';
const black = '#1d2024';
const red = '#c0241b';
const ochre = '#e0a02b';
const skin = '#f6d9b8';
export const suitColours: Readonly<Record<PackSuit, string>> = {
  spades: black,
  hearts: red,
  diamonds: red,
  clubs: black,
};
/** Each about 100 units across, middle at the origin. */
export const suitShapes: Readonly<Record<PackSuit, string>> = {
  hearts:
    'M0 50C-14 30-50 8-50-20C-50-38-38-48-25-48C-12-48-3-39 0-28C3-39 12-48 25-48C38-48 50-38 50-20C50 8 14 30 0 50Z',
  diamonds:
    'M0-54C10-32 24-14 40 0C24 14 10 32 0 54C-10 32-24 14-40 0C-24-14-10-32 0-54Z',
  spades:
    'M0-52C14-30 48-10 48 16C48 32 37 40 26 40C17 40 9 36 4 28C5 40 9 47 17 52H-17C-9 47-5 40-4 28C-9 36-17 40-26 40C-37 40-48 32-48 16C-48-10-14-30 0-52Z',
  clubs:
    'M0-52A23 23 0 0 1 19-16A23 23 0 1 1 5 16C6 34 9 45 18 52H-18C-9 45-6 34-5 16A23 23 0 1 1-19-16A23 23 0 0 1 0-52Z',
};

const pip = (
  suit: PackSuit,
  x: number,
  y: number,
  size: number,
  turned = false,
) =>
  `<path d="${suitShapes[suit]}" transform="translate(${x} ${y}) scale(${round(size / 100)})${turned ? ' rotate(180)' : ''}"/>`;

const sheet = `<rect x="-100" y="-140" width="200" height="280" rx="13" fill="${paper}" stroke="#5d574b" stroke-width="2"/>`;

/** Where the pips of a number stand: column -1 to 1, row -1 to 1. The lower half is upside down. */
const pipsOf: Readonly<Record<number, readonly (readonly [number, number])[]>> =
  (() => {
    const sides = (...rows: number[]) =>
      rows.flatMap((y) => [[-1, y] as const, [1, y] as const]);
    const third = 1 / 3;
    return {
      2: [
        [0, -1],
        [0, 1],
      ],
      3: [
        [0, -1],
        [0, 0],
        [0, 1],
      ],
      4: sides(-1, 1),
      5: [...sides(-1, 1), [0, 0]],
      6: sides(-1, 0, 1),
      7: [...sides(-1, 0, 1), [0, -0.5]],
      8: [...sides(-1, 0, 1), [0, -0.5], [0, 0.5]],
      9: [...sides(-1, -third, third, 1), [0, 0]],
      10: [...sides(-1, -third, third, 1), [0, -2 * third], [0, 2 * third]],
    };
  })();

const line = `fill="none" stroke="${black}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"`;
const face = (y: number) =>
  `<path d="M-15 ${y - 16}H15V${y + 4}C15 ${y + 16} 7 ${y + 23} 0 ${y + 23}C-7 ${y + 23}-15 ${y + 16}-15 ${y + 4}Z" fill="${skin}" stroke="${black}" stroke-width="2.6"/>` +
  `<path d="M-9.500 ${y - 3}h5M4.500 ${y - 3}h5M0 ${y - 2}l-2.500 8h3M-4 ${y + 12.5}h8" ${line}/>`;

/** The upper half of a figure, from the hat down to the middle of the card. */
const figures: Readonly<
  Record<number, (robe: string, trim: string) => string>
> = {
  // A lad with a soft cap and a feather.
  11: (robe, trim) =>
    `<path d="M-64 0L-52-31C-44-40-30-42-14-42H14C30-42 44-40 52-31L64 0Z" fill="${robe}" stroke="${black}" stroke-width="2.600"/>` +
    `<path d="M-42-35L-36 0M-26-40L-18 0M42-35L36 0M26-40L18 0" stroke="${trim}" stroke-width="5"/>` +
    `<path d="M-15-43L0-14L15-43Z" fill="${paper}" stroke="${black}" stroke-width="2.600" stroke-linejoin="round"/>` +
    `<path d="M-24-88C-30-66-28-52-20-47H20C28-52 30-66 24-88Z" fill="${ochre}" stroke="${black}" stroke-width="2.600"/>` +
    face(-70) +
    `<path d="M-30-84C-34-104-10-112 12-108C28-105 34-94 30-84C12-90-12-90-30-84Z" fill="${robe}" stroke="${black}" stroke-width="2.600" stroke-linejoin="round"/>` +
    `<path d="M22-90C40-94 52-106 55-122C40-118 26-108 22-90Z" fill="${paper}" stroke="${black}" stroke-width="2.600" stroke-linejoin="round"/><path d="M22-90L46-113" ${line}/>`,
  // A lady with a veil and a tulip.
  12: (robe, trim) =>
    `<path d="M-32-86C-40-50-48-24-60 0H60C48-24 40-50 32-86C24-104-24-104-32-86Z" fill="${trim}" stroke="${black}" stroke-width="2.600"/>` +
    `<path d="M-38 0C-36-24-26-36-13-40H13C26-36 36-24 38 0Z" fill="${robe}" stroke="${black}" stroke-width="2.600"/>` +
    `<path d="M-13-41C-9-30 9-30 13-41" fill="${skin}" stroke="${black}" stroke-width="2.600"/><g fill="${ochre}"><circle cx="-10" cy="-26" r="3.400"/><circle cy="-22" r="3.400"/><circle cx="10" cy="-26" r="3.400"/></g>` +
    `<path d="M-21-90C-24-70-22-58-15-50C-15-70-10-82 0-86C10-82 15-70 15-50C22-58 24-70 21-90Z" fill="${black}"/>` +
    face(-68) +
    `<path d="M-19-80C-12-88-4-88 0-90C4-88 12-88 19-80V-92H-19Z" fill="${black}"/>` +
    `<path d="M-26-92L-22-112L-11-101L0-116L11-101L22-112L26-92C10-98-10-98-26-92Z" fill="${ochre}" stroke="${black}" stroke-width="2.600" stroke-linejoin="round"/>` +
    `<path d="M44 0C44-16 44-26 45-36M44-10C50-20 56-22 60-22" ${line}/><path d="M36-56C36-42 40-36 45-36C50-36 54-42 54-56L49-49L45-58L41-49Z" fill="${robe}" stroke="${black}" stroke-width="2.400" stroke-linejoin="round"/>`,
  // A bearded man with a tall crown.
  13: (robe, trim) =>
    `<path d="M-64 0L-54-33C-46-42-32-45-16-46H16C32-45 46-42 54-33L64 0Z" fill="${robe}" stroke="${black}" stroke-width="2.600"/>` +
    `<path d="M-64 0L-54-33L-20 0ZM64 0L54-33L20 0Z" fill="${trim}" stroke="${black}" stroke-width="2.600" stroke-linejoin="round"/>` +
    `<path d="M-23-88C-27-70-26-58-22-52H22C26-58 27-70 23-88Z" fill="${black}"/>` +
    face(-72) +
    `<path d="M-18-72C-24-46-14-22 0-14C14-22 24-46 18-72C14-62 8-62 0-64C-8-62-14-62-18-72Z" fill="${black}"/><path d="M-5-56H5" stroke="${skin}" stroke-width="3" stroke-linecap="round"/>` +
    `<path d="M-27-86L-33-116L-16-104L0-124L16-104L33-116L27-86C10-91-10-91-27-86Z" fill="${ochre}" stroke="${black}" stroke-width="2.600" stroke-linejoin="round"/>` +
    `<path d="M-24-93C-8-98 8-98 24-93" ${line}/><circle cy="-104" r="4" fill="${red}"/>`,
};

const names: Readonly<Record<number, string>> = {
  1: 'A',
  11: 'J',
  12: 'Q',
  13: 'K',
};

const drawn = new Map<string, string>();
/** The printed side of a card. */
export function packArt({ suit, rank }: PackFace): string {
  const key = suit + rank;
  const known = drawn.get(key);
  if (known) return known;
  const colour = suitColours[suit];
  const text = names[rank] ?? String(rank);
  // The ten is set tight, so that every index is equally wide.
  const index =
    `<text x="-77" y="-90" text-anchor="middle" font-family="Asap,sans-serif" font-weight="800" font-size="${rank === 10 ? 50 : 56}" font-stretch="80%"${rank === 10 ? ' letter-spacing="-5"' : ''}>${text}</text>` +
    pip(suit, -77, -63, 33);
  let middle: string;
  if (rank === 1) middle = pip(suit, 0, 0, 104);
  else if (rank < 11)
    middle = pipsOf[rank]!.map(([x, y]) =>
      pip(suit, x * 29, round(y * 88), 37, y > 0),
    ).join('');
  else {
    const isRed = colour === red;
    const half = figures[rank]!(
      isRed ? red : '#2b4a63',
      isRed ? '#2b4a63' : ochre,
    );
    middle = `${half}<g transform="rotate(180)">${half}</g><path d="M-60 0H60" stroke="${black}" stroke-width="2.600"/>`;
  }
  const art = `${sheet}<g fill="${colour}">${rank > 10 ? `<g transform="scale(1.02)">${middle}</g>` : middle}${index}<g transform="rotate(180)">${index}</g></g>`;
  drawn.set(key, art);
  return art;
}

/** The back: a lattice of small diamonds in one colour, the same either way up. */
export const packBack: string = (() => {
  const [w, h, step] = [84, 120, 24];
  let lattice = '';
  // Slanting threads from edge to edge of the printed field.
  for (let c = -w - h + step / 2; c < w + h; c += step)
    for (const side of [1, -1]) {
      const from = Math.max(-w, c - h);
      const to = Math.min(w, c + h);
      if (from < to)
        lattice += `M${side * from} ${c - from}L${side * to} ${c - to}`;
    }
  return `${sheet}<rect x="${-w}" y="${-h}" width="${2 * w}" height="${2 * h}" rx="5" fill="#a32a22"/><path d="${lattice}" stroke="#f3d9c4" stroke-width="3.400"/><rect x="${-w}" y="${-h}" width="${2 * w}" height="${2 * h}" rx="5" fill="none" stroke="#a32a22" stroke-width="7"/>`;
})();
